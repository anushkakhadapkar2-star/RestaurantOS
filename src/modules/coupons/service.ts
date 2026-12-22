import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction, type TenantTransaction } from "@/db";
import { couponRedemptions, coupons } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export interface ValidatedCouponResult {
  couponId: string;
  code: string;
  description: string | null;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  discountMinor: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
}

export function calculateCouponDiscountMinor(
  coupon: {
    discountType: "percentage" | "fixed_amount";
    discountValue: number;
    maxDiscountMinor: number | null;
  },
  subtotalMinor: number
): number {
  if (subtotalMinor <= 0) return 0;

  let discount =
    coupon.discountType === "percentage"
      ? Math.floor((subtotalMinor * coupon.discountValue) / 10000)
      : coupon.discountValue;

  if (coupon.maxDiscountMinor !== null && discount > coupon.maxDiscountMinor) {
    discount = coupon.maxDiscountMinor;
  }

  return Math.max(0, Math.min(discount, subtotalMinor));
}

export async function validateCouponInTx(
  tx: TenantTransaction,
  restaurantId: string,
  params: {
    code: string;
    subtotalMinor: number;
    userId?: string | null;
    customerEmail?: string | null;
    lockRow?: boolean;
    items?: Array<{ dishId: string; categoryId?: string | null; lineTotalMinor: number }>;
  }
): Promise<ValidatedCouponResult> {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!normalizedCode) {
    throw new ValidationError("Coupon code cannot be empty");
  }

  const row = params.lockRow
    ? (
        await tx.execute<{
          id: string;
          code: string;
          description: string | null;
          discount_type: "percentage" | "fixed_amount";
          discount_value: number;
          min_order_minor: number;
          max_discount_minor: number | null;
          max_total_uses: number | null;
          used_count: number;
          max_uses_per_customer: number;
          valid_from: Date;
          valid_until: Date;
          applicable_dish_ids: string[] | null;
          applicable_category_ids: string[] | null;
          is_active: boolean;
        }>(sql`
          SELECT id, code, description, discount_type, discount_value, min_order_minor,
                 max_discount_minor, max_total_uses, used_count, max_uses_per_customer,
                 valid_from, valid_until, applicable_dish_ids, applicable_category_ids, is_active
          FROM public.coupons
          WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
            AND code = ${normalizedCode}
          FOR UPDATE
        `)
      ).rows[0]
    : await tx
        .select()
        .from(coupons)
        .where(
          and(
            eq(coupons.restaurantId, restaurantId),
            eq(coupons.code, normalizedCode)
          )
        )
        .limit(1)
        .then((rows) =>
          rows[0]
            ? {
                id: rows[0].id,
                code: rows[0].code,
                description: rows[0].description,
                discount_type: rows[0].discountType,
                discount_value: rows[0].discountValue,
                min_order_minor: rows[0].minOrderMinor,
                max_discount_minor: rows[0].maxDiscountMinor,
                max_total_uses: rows[0].maxTotalUses,
                used_count: rows[0].usedCount,
                max_uses_per_customer: rows[0].maxUsesPerCustomer,
                valid_from: rows[0].validFrom,
                valid_until: rows[0].validUntil,
                applicable_dish_ids: rows[0].applicableDishIds ?? null,
                applicable_category_ids: rows[0].applicableCategoryIds ?? null,
                is_active: rows[0].isActive,
              }
            : undefined
        );

  if (!row) {
    throw new ValidationError(`Coupon '${normalizedCode}' does not exist`);
  }
  if (!row.is_active) {
    throw new ValidationError(`Coupon '${normalizedCode}' is currently inactive`);
  }

  const now = new Date();
  if (now < new Date(row.valid_from)) {
    throw new ValidationError(`Coupon '${normalizedCode}' is not active yet`);
  }
  if (now > new Date(row.valid_until)) {
    throw new ValidationError(`Coupon '${normalizedCode}' has expired`);
  }
  if (params.subtotalMinor < row.min_order_minor) {
    const shortfall = ((row.min_order_minor - params.subtotalMinor) / 100).toFixed(2);
    throw new ValidationError(
      `Add ₹${shortfall} more to apply coupon '${normalizedCode}'`
    );
  }
  if (row.max_total_uses !== null && row.used_count >= row.max_total_uses) {
    throw new ConflictError(`Coupon '${normalizedCode}' has reached its maximum usage limit`);
  }

  if (row.max_uses_per_customer > 0) {
    let customerUses = 0;
    if (params.userId) {
      const res = await tx.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::pg_catalog.text AS cnt
        FROM public.coupon_redemptions
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND coupon_id = ${row.id}::pg_catalog.uuid
          AND user_id = ${params.userId}::pg_catalog.uuid
      `);
      customerUses = Number(res.rows[0]?.cnt ?? 0);
    } else if (params.customerEmail?.trim()) {
      const email = params.customerEmail.trim().toLowerCase();
      const res = await tx.execute<{ cnt: string }>(sql`
        SELECT COUNT(*)::pg_catalog.text AS cnt
        FROM public.coupon_redemptions
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND coupon_id = ${row.id}::pg_catalog.uuid
          AND LOWER(customer_email) = ${email}
      `);
      customerUses = Number(res.rows[0]?.cnt ?? 0);
    }

    if (customerUses >= row.max_uses_per_customer) {
      throw new ConflictError(
        `You have already used coupon '${normalizedCode}' the maximum allowed times`
      );
    }
  }

  let discountBaseMinor = params.subtotalMinor;
  const hasDishScope = Array.isArray(row.applicable_dish_ids) && row.applicable_dish_ids.length > 0;
  const hasCatScope =
    Array.isArray(row.applicable_category_ids) && row.applicable_category_ids.length > 0;

  if ((hasDishScope || hasCatScope) && params.items && params.items.length > 0) {
    const eligibleSum = params.items.reduce((sum, item) => {
      const dishMatch = hasDishScope && row.applicable_dish_ids!.includes(item.dishId);
      const catMatch =
        hasCatScope &&
        item.categoryId &&
        row.applicable_category_ids!.includes(item.categoryId);
      return dishMatch || catMatch ? sum + item.lineTotalMinor : sum;
    }, 0);
    if (eligibleSum <= 0) {
      throw new ValidationError(
        `Coupon '${normalizedCode}' does not apply to the dishes currently in your cart`
      );
    }
    discountBaseMinor = eligibleSum;
  }

  const discountMinor = calculateCouponDiscountMinor(
    {
      discountType: row.discount_type,
      discountValue: row.discount_value,
      maxDiscountMinor: row.max_discount_minor,
    },
    discountBaseMinor
  );

  return {
    couponId: row.id,
    code: row.code,
    description: row.description,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    discountMinor,
    minOrderMinor: row.min_order_minor,
    maxDiscountMinor: row.max_discount_minor,
  };
}

export async function validateCouponPublic(
  restaurantId: string,
  params: {
    code: string;
    subtotalMinor: number;
    userId?: string | null;
    customerEmail?: string | null;
    items?: Array<{ dishId: string; categoryId?: string | null; lineTotalMinor: number }>;
  }
): Promise<ValidatedCouponResult> {
  return withTenantTransaction(restaurantId, async (tx) =>
    validateCouponInTx(tx, restaurantId, { ...params, lockRow: false })
  );
}

export const couponInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, "Coupon code must be at least 3 characters")
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, "Code may only contain letters, numbers, - and _")
      .transform((s) => s.toUpperCase()),
    description: z.string().trim().max(255).nullable().optional(),
    discountType: z.enum(["percentage", "fixed_amount"]),
    discountValue: z.coerce.number().int().min(1),
    minOrderMinor: z.coerce.number().int().min(0).default(0),
    maxDiscountMinor: z.coerce.number().int().min(1).nullable().optional(),
    maxTotalUses: z.coerce.number().int().min(1).nullable().optional(),
    maxUsesPerCustomer: z.coerce.number().int().min(1).max(1000).default(1),
    validFrom: z.string().datetime({ offset: true }).or(z.string().min(10)),
    validUntil: z.string().datetime({ offset: true }).or(z.string().min(10)),
    applicableDishIds: z.array(z.string().uuid()).nullable().optional(),
    applicableCategoryIds: z.array(z.string().uuid()).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.discountType === "percentage" && val.discountValue > 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discountValue"],
        message: "Percentage discount cannot exceed 100% (10000 bps)",
      });
    }
    const start = new Date(val.validFrom);
    const end = new Date(val.validUntil);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["validUntil"],
        message: "Expiry date must be after start date",
      });
    }
  });

export const couponUpdateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/)
    .transform((s) => s.toUpperCase())
    .optional(),
  description: z.string().trim().max(255).nullable().optional(),
  discountType: z.enum(["percentage", "fixed_amount"]).optional(),
  discountValue: z.coerce.number().int().min(1).optional(),
  minOrderMinor: z.coerce.number().int().min(0).optional(),
  maxDiscountMinor: z.coerce.number().int().min(1).nullable().optional(),
  maxTotalUses: z.coerce.number().int().min(1).nullable().optional(),
  maxUsesPerCustomer: z.coerce.number().int().min(1).max(1000).optional(),
  validFrom: z.string().min(10).optional(),
  validUntil: z.string().min(10).optional(),
  applicableDishIds: z.array(z.string().uuid()).nullable().optional(),
  applicableCategoryIds: z.array(z.string().uuid()).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function listAdminCoupons(restaurantId: string) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(coupons)
      .where(eq(coupons.restaurantId, restaurantId))
      .orderBy(desc(coupons.createdAt));

    return rows.map((c) => ({
      id: c.id,
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue: c.discountValue,
      minOrderMinor: c.minOrderMinor,
      maxDiscountMinor: c.maxDiscountMinor,
      maxTotalUses: c.maxTotalUses,
      usedCount: c.usedCount,
      maxUsesPerCustomer: c.maxUsesPerCustomer,
      validFromIso: c.validFrom.toISOString(),
      validUntilIso: c.validUntil.toISOString(),
      applicableDishIds: c.applicableDishIds ?? [],
      applicableCategoryIds: c.applicableCategoryIds ?? [],
      isActive: c.isActive,
      createdAtIso: c.createdAt.toISOString(),
    }));
  });
}

export async function createAdminCoupon(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = couponInputSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const existing = await tx
      .select({ id: coupons.id })
      .from(coupons)
      .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.code, input.code)))
      .limit(1);

    if (existing[0]) {
      throw new ConflictError(`Coupon code '${input.code}' already exists`);
    }

    const [created] = await tx
      .insert(coupons)
      .values({
        restaurantId,
        code: input.code,
        description: input.description ?? null,
        discountType: input.discountType,
        discountValue: input.discountValue,
        minOrderMinor: input.minOrderMinor,
        maxDiscountMinor: input.maxDiscountMinor ?? null,
        maxTotalUses: input.maxTotalUses ?? null,
        maxUsesPerCustomer: input.maxUsesPerCustomer,
        validFrom: new Date(input.validFrom),
        validUntil: new Date(input.validUntil),
        applicableDishIds:
          input.applicableDishIds && input.applicableDishIds.length > 0
            ? input.applicableDishIds
            : null,
        applicableCategoryIds:
          input.applicableCategoryIds && input.applicableCategoryIds.length > 0
            ? input.applicableCategoryIds
            : null,
        isActive: input.isActive,
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "coupon.created",
      resourceType: "coupon",
      resourceId: created!.id,
      metadata: { code: created!.code, discountType: created!.discountType, discountValue: created!.discountValue },
    });

    return created!;
  });
}

export async function updateAdminCoupon(
  restaurantId: string,
  couponId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = couponUpdateSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(coupons)
      .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.id, couponId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Coupon not found");
    }

    const nextFrom = input.validFrom ? new Date(input.validFrom) : existing.validFrom;
    const nextUntil = input.validUntil ? new Date(input.validUntil) : existing.validUntil;
    if (nextUntil <= nextFrom) {
      throw new ValidationError("Expiry date must be after start date");
    }

    const nextType = input.discountType ?? existing.discountType;
    const nextValue = input.discountValue ?? existing.discountValue;
    if (nextType === "percentage" && nextValue > 10000) {
      throw new ValidationError("Percentage discount cannot exceed 100%");
    }

    if (input.maxTotalUses !== undefined && input.maxTotalUses !== null && input.maxTotalUses < existing.usedCount) {
      throw new ConflictError(
        `Max total uses cannot be less than already redeemed count (${existing.usedCount})`
      );
    }

    const [updated] = await tx
      .update(coupons)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
        ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
        ...(input.minOrderMinor !== undefined ? { minOrderMinor: input.minOrderMinor } : {}),
        ...(input.maxDiscountMinor !== undefined ? { maxDiscountMinor: input.maxDiscountMinor } : {}),
        ...(input.maxTotalUses !== undefined ? { maxTotalUses: input.maxTotalUses } : {}),
        ...(input.maxUsesPerCustomer !== undefined ? { maxUsesPerCustomer: input.maxUsesPerCustomer } : {}),
        validFrom: nextFrom,
        validUntil: nextUntil,
        ...(input.applicableDishIds !== undefined
          ? {
              applicableDishIds:
                input.applicableDishIds && input.applicableDishIds.length > 0
                  ? input.applicableDishIds
                  : null,
            }
          : {}),
        ...(input.applicableCategoryIds !== undefined
          ? {
              applicableCategoryIds:
                input.applicableCategoryIds && input.applicableCategoryIds.length > 0
                  ? input.applicableCategoryIds
                  : null,
            }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.id, couponId)))
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "coupon.updated",
      resourceType: "coupon",
      resourceId: updated!.id,
      metadata: { code: updated!.code, isActive: updated!.isActive },
    });

    return updated!;
  });
}

export async function deleteAdminCoupon(
  restaurantId: string,
  couponId: string,
  actor: { userId: string; role: string }
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(coupons)
      .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.id, couponId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Coupon not found");
    }

    const redemptions = await tx
      .select({ id: couponRedemptions.id })
      .from(couponRedemptions)
      .where(
        and(
          eq(couponRedemptions.restaurantId, restaurantId),
          eq(couponRedemptions.couponId, couponId)
        )
      )
      .limit(1);

    if (redemptions.length > 0) {
      // Preserve FK integrity by archiving/deactivating coupons with redemption history
      const [archived] = await tx
        .update(coupons)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.id, couponId)))
        .returning();

      await recordAuditLog(tx, {
        restaurantId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: "coupon.deactivated",
        resourceType: "coupon",
        resourceId: couponId,
        metadata: { code: existing.code, reason: "Has redemptions" },
      });

      return { archived: true, coupon: archived };
    }

    await tx
      .delete(coupons)
      .where(and(eq(coupons.restaurantId, restaurantId), eq(coupons.id, couponId)));

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "coupon.deleted",
      resourceType: "coupon",
      resourceId: couponId,
      metadata: { code: existing.code },
    });

    return { archived: false, deletedId: couponId };
  });
}
