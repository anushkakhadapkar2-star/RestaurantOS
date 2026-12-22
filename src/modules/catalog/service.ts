import { and, asc, eq, gte, isNull, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import {
  categories,
  coupons,
  diningTables,
  dishInventory,
  dishModifierGroups,
  dishVariants,
  dishes,
  inventoryMovements,
  modifierGroups,
  modifierOptions,
  operatingHourOverrides,
  operatingHours,
  restaurantSettings,
  restaurants,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { resolveDishImage } from "@/modules/dashboard/food-catalog";
import { resolveRazorpayMerchantConfig } from "@/modules/payments/service";
import { isRestaurantOpenAt } from "@/modules/tenancy/opening-hours";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export interface DishVariantDTO {
  id: string;
  name: string;
  priceDeltaMinor: number;
  isDefault: boolean;
  isAvailable: boolean;
  sortOrder: number;
}

export interface ModifierOptionDTO {
  id: string;
  groupId: string;
  name: string;
  priceDeltaMinor: number;
  isAvailable: boolean;
  sortOrder: number;
}

export interface ModifierGroupDTO {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  options: ModifierOptionDTO[];
}

export interface PublicDishDTO {
  id: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  name: string;
  slug: string;
  description: string | null;
  priceMinor: number;
  discountedPriceMinor: number | null;
  effectivePriceMinor: number;
  costPriceMinor: number | null;
  imageKey: string | null;
  imageSrc: string;
  prepMinutes: number;
  calories: number | null;
  spiceLevel: number;
  dietaryTags: string[];
  allergens: string[];
  isFeatured: boolean;
  isAvailable: boolean;
  trackInventory: boolean;
  stockQuantity: number | null;
  lowStockThreshold: number | null;
  autoDisableOnZero: boolean;
  inStock: boolean;
  sortOrder: number;
  variants: DishVariantDTO[];
  modifierGroups: ModifierGroupDTO[];
}

export interface PublicCategoryDTO {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface PublicCouponOfferDTO {
  id: string;
  code: string;
  description: string | null;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  validUntilIso: string;
}

export interface PublicStorefrontDTO {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    phone: string | null;
    email: string | null;
    addressLine1: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    countryCode: string;
    currency: string;
    timezone: string;
    isOpenNow: boolean;
  };
  settings: {
    taxRateBps: number;
    taxInclusive: boolean;
    serviceChargeBps: number;
    deliveryFeeMinor: number;
    minDeliveryOrderMinor: number;
    freeDeliveryThresholdMinor: number | null;
    estimatedPrepMinutes: number;
    acceptingOrders: boolean;
    kitchenBusyMode: boolean;
    busyExtraMinutes: number;
    autoAcceptOrders: boolean;
    enabledOrderTypes: Array<"dine_in" | "takeaway" | "delivery">;
    allowGuestCheckout: boolean;
    customerCancelGraceSeconds: number;
    paymentProvider: string;
    onlinePaymentsEnabled: boolean;
    razorpayKeyId: string | null;
    paymentTestModeAvailable: boolean;
  };
  operatingHours: Array<{
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }>;
  categories: PublicCategoryDTO[];
  dishes: PublicDishDTO[];
  offers: PublicCouponOfferDTO[];
  tables: Array<{
    id: string;
    tableNumber: string;
    label: string | null;
    zone: string;
    capacity: number;
    status: string;
  }>;
}

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || `item-${Date.now()}`;
}

export async function getPublicStorefrontData(
  host?: string | null,
  includeHidden = false
): Promise<PublicStorefrontDTO> {
  const tenant = await resolveTenantContext({ host });
  const now = new Date();

  return withTenantTransaction(tenant.restaurantId, async (tx) => {
    const [rest] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, tenant.restaurantId))
      .limit(1);

    if (!rest) {
      throw new NotFoundError("Restaurant not found");
    }

    const [settingsRow] = await tx
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, tenant.restaurantId))
      .limit(1);

    const hoursRows = await tx
      .select()
      .from(operatingHours)
      .where(eq(operatingHours.restaurantId, tenant.restaurantId))
      .orderBy(asc(operatingHours.dayOfWeek), asc(operatingHours.sortOrder));

    const overrideRows = await tx
      .select()
      .from(operatingHourOverrides)
      .where(eq(operatingHourOverrides.restaurantId, tenant.restaurantId));

    const categoryRows = await tx
      .select()
      .from(categories)
      .where(
        includeHidden
          ? eq(categories.restaurantId, tenant.restaurantId)
          : and(eq(categories.restaurantId, tenant.restaurantId), eq(categories.isActive, true))
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    const catMap = new Map(categoryRows.map((c) => [c.id, c]));

    const allCats = includeHidden
      ? categoryRows
      : await tx
          .select()
          .from(categories)
          .where(eq(categories.restaurantId, tenant.restaurantId));
    for (const c of allCats) {
      if (!catMap.has(c.id)) catMap.set(c.id, c);
    }

    const dishRows = await tx
      .select()
      .from(dishes)
      .where(
        and(eq(dishes.restaurantId, tenant.restaurantId), isNull(dishes.deletedAt))
      )
      .orderBy(asc(dishes.sortOrder), asc(dishes.name));

    const invRows = await tx
      .select()
      .from(dishInventory)
      .where(eq(dishInventory.restaurantId, tenant.restaurantId));
    const invByDish = new Map(invRows.map((i) => [i.dishId, i]));

    const variantRows = await tx
      .select()
      .from(dishVariants)
      .where(eq(dishVariants.restaurantId, tenant.restaurantId))
      .orderBy(asc(dishVariants.sortOrder), asc(dishVariants.name));
    const variantsByDish = new Map<string, DishVariantDTO[]>();
    for (const v of variantRows) {
      const list = variantsByDish.get(v.dishId) ?? [];
      list.push({
        id: v.id,
        name: v.name,
        priceDeltaMinor: v.priceDeltaMinor,
        isDefault: v.isDefault,
        isAvailable: v.isAvailable,
        sortOrder: v.sortOrder,
      });
      variantsByDish.set(v.dishId, list);
    }

    const modGroupRows = await tx
      .select()
      .from(modifierGroups)
      .where(eq(modifierGroups.restaurantId, tenant.restaurantId));
    const modGroupMap = new Map(modGroupRows.map((g) => [g.id, g]));

    const modOptRows = await tx
      .select()
      .from(modifierOptions)
      .where(eq(modifierOptions.restaurantId, tenant.restaurantId))
      .orderBy(asc(modifierOptions.sortOrder), asc(modifierOptions.name));
    const optsByGroup = new Map<string, ModifierOptionDTO[]>();
    for (const o of modOptRows) {
      const list = optsByGroup.get(o.groupId) ?? [];
      list.push({
        id: o.id,
        groupId: o.groupId,
        name: o.name,
        priceDeltaMinor: o.priceDeltaMinor,
        isAvailable: o.isAvailable,
        sortOrder: o.sortOrder,
      });
      optsByGroup.set(o.groupId, list);
    }

    const dishModLinks = await tx
      .select()
      .from(dishModifierGroups)
      .where(eq(dishModifierGroups.restaurantId, tenant.restaurantId))
      .orderBy(asc(dishModifierGroups.sortOrder));
    const modsByDish = new Map<string, ModifierGroupDTO[]>();
    for (const link of dishModLinks) {
      const grp = modGroupMap.get(link.modifierGroupId);
      if (!grp) continue;
      const list = modsByDish.get(link.dishId) ?? [];
      list.push({
        id: grp.id,
        name: grp.name,
        minSelect: grp.minSelect,
        maxSelect: grp.maxSelect,
        isRequired: grp.isRequired,
        options: (optsByGroup.get(grp.id) ?? []).filter((o) =>
          includeHidden ? true : o.isAvailable
        ),
      });
      modsByDish.set(link.dishId, list);
    }

    const activeCoupons = await tx
      .select()
      .from(coupons)
      .where(
        and(
          eq(coupons.restaurantId, tenant.restaurantId),
          eq(coupons.isActive, true),
          lte(coupons.validFrom, now),
          gte(coupons.validUntil, now)
        )
      )
      .orderBy(asc(coupons.minOrderMinor));

    const tableRows = await tx
      .select({
        id: diningTables.id,
        tableNumber: diningTables.tableNumber,
        label: diningTables.label,
        zone: diningTables.zone,
        capacity: diningTables.capacity,
        status: diningTables.status,
      })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.restaurantId, tenant.restaurantId),
          eq(diningTables.isActive, true)
        )
      )
      .orderBy(asc(diningTables.tableNumber));

    const isOpenNow =
      hoursRows.length > 0
        ? isRestaurantOpenAt(
            hoursRows.map((h) => ({
              dayOfWeek: h.dayOfWeek,
              openTime: h.openTime,
              closeTime: h.closeTime,
              isClosed: h.isClosed,
            })),
            overrideRows.map((o) => ({
              overrideDate: o.overrideDate,
              isClosed: o.isClosed,
              openTime: o.openTime,
              closeTime: o.closeTime,
            })),
            rest.timezone
          )
        : true;

    const razorpayCfg = await resolveRazorpayMerchantConfig(tenant.restaurantId, tx);
    const razorpayKeyId = razorpayCfg.keyId;
    const onlinePaymentsEnabled = razorpayCfg.isConfigured;
    const paymentTestModeAvailable =
      process.env.NODE_ENV !== "production" && !razorpayCfg.isConfigured;

    const mappedDishes: PublicDishDTO[] = dishRows
      .filter((d) => {
        if (includeHidden) return true;
        const cat = catMap.get(d.categoryId);
        return cat ? cat.isActive : true;
      })
      .map((d) => {
        const cat = catMap.get(d.categoryId);
        const inv = invByDish.get(d.id);
        const stockQuantity = d.trackInventory ? (inv?.stockQuantity ?? 0) : null;
        const inStock =
          d.isAvailable && (!d.trackInventory || (stockQuantity ?? 0) > 0);
        const effectivePriceMinor =
          d.discountedPriceMinor !== null && d.discountedPriceMinor < d.priceMinor
            ? d.discountedPriceMinor
            : d.priceMinor;
        return {
          id: d.id,
          categoryId: d.categoryId,
          categoryName: cat?.name ?? "Menu",
          categorySlug: cat?.slug ?? "menu",
          name: d.name,
          slug: d.slug,
          description: d.description,
          priceMinor: d.priceMinor,
          discountedPriceMinor: d.discountedPriceMinor ?? null,
          effectivePriceMinor,
          costPriceMinor: includeHidden ? (d.costPriceMinor ?? null) : null,
          imageKey: d.imageKey,
          imageSrc: resolveDishImage(d.imageKey, d.slug, d.name),
          prepMinutes: d.prepMinutes,
          calories: d.calories,
          spiceLevel: d.spiceLevel,
          dietaryTags: d.dietaryTags,
          allergens: d.allergens,
          isFeatured: d.isFeatured,
          isAvailable: d.isAvailable,
          trackInventory: d.trackInventory,
          stockQuantity,
          lowStockThreshold: inv?.lowStockThreshold ?? 5,
          autoDisableOnZero: inv?.autoDisableOnZero ?? true,
          inStock,
          sortOrder: d.sortOrder,
          variants: (variantsByDish.get(d.id) ?? []).filter((v) =>
            includeHidden ? true : v.isAvailable
          ),
          modifierGroups: modsByDish.get(d.id) ?? [],
        };
      });

    return {
      restaurant: {
        id: rest.id,
        name: rest.name,
        slug: rest.slug,
        description: rest.description,
        phone: rest.phone,
        email: rest.email,
        addressLine1: rest.addressLine1,
        city: rest.city,
        state: rest.state,
        postalCode: rest.postalCode,
        countryCode: rest.countryCode,
        currency: rest.currency,
        timezone: rest.timezone,
        isOpenNow,
      },
      settings: {
        taxRateBps: settingsRow?.taxRateBps ?? 500,
        taxInclusive: settingsRow?.taxInclusive ?? false,
        serviceChargeBps: settingsRow?.serviceChargeBps ?? 0,
        deliveryFeeMinor: settingsRow?.deliveryFeeMinor ?? 4000,
        minDeliveryOrderMinor: settingsRow?.minDeliveryOrderMinor ?? 25000,
        freeDeliveryThresholdMinor: settingsRow?.freeDeliveryThresholdMinor ?? null,
        estimatedPrepMinutes: settingsRow?.estimatedPrepMinutes ?? 25,
        acceptingOrders: settingsRow?.acceptingOrders ?? true,
        kitchenBusyMode: settingsRow?.kitchenBusyMode ?? false,
        busyExtraMinutes: settingsRow?.busyExtraMinutes ?? 15,
        autoAcceptOrders: settingsRow?.autoAcceptOrders ?? false,
        enabledOrderTypes: (settingsRow?.enabledOrderTypes ?? [
          "dine_in",
          "takeaway",
          "delivery",
        ]) as Array<"dine_in" | "takeaway" | "delivery">,
        allowGuestCheckout: settingsRow?.allowGuestCheckout ?? true,
        customerCancelGraceSeconds: settingsRow?.customerCancelGraceSeconds ?? 120,
        paymentProvider: razorpayCfg.isConfigured
          ? "razorpay"
          : (process.env.PAYMENT_PROVIDER ?? "manual"),
        onlinePaymentsEnabled,
        razorpayKeyId,
        paymentTestModeAvailable,
      },
      operatingHours: hoursRows.map((h) => ({
        dayOfWeek: h.dayOfWeek,
        openTime: h.openTime,
        closeTime: h.closeTime,
        isClosed: h.isClosed,
      })),
      categories: categoryRows.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        sortOrder: c.sortOrder,
        isActive: c.isActive,
      })),
      dishes: mappedDishes,
      offers: activeCoupons
        .filter((c) => c.maxTotalUses === null || c.usedCount < c.maxTotalUses)
        .map((c) => ({
          id: c.id,
          code: c.code,
          description: c.description,
          discountType: c.discountType,
          discountValue: c.discountValue,
          minOrderMinor: c.minOrderMinor,
          maxDiscountMinor: c.maxDiscountMinor,
          validUntilIso: c.validUntil.toISOString(),
        })),
      tables: tableRows,
    };
  });
}

export async function getPublicDishBySlug(
  slug: string,
  host?: string | null
): Promise<{ storefront: PublicStorefrontDTO; dish: PublicDishDTO }> {
  const storefront = await getPublicStorefrontData(host, false);
  const dish = storefront.dishes.find(
    (d) => d.slug.toLowerCase() === slug.toLowerCase()
  );
  if (!dish) {
    throw new NotFoundError(`Dish '${slug}' not found`);
  }
  return { storefront, dish };
}

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(10),
  isActive: z.boolean().default(true),
});

export async function listAdminCategories(
  restaurantId: string
): Promise<PublicCategoryDTO[]> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(categories)
      .where(eq(categories.restaurantId, restaurantId))
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
    }));
  });
}

export const updateCategorySchema = createCategorySchema.partial();

export async function createAdminCategory(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = createCategorySchema.parse(rawInput);
  const baseSlug = slugify(input.name);

  return withTenantTransaction(restaurantId, async (tx) => {
    const existing = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.restaurantId, restaurantId), eq(categories.slug, baseSlug)))
      .limit(1);

    const finalSlug = existing[0] ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const [created] = await tx
      .insert(categories)
      .values({
        restaurantId,
        name: input.name,
        slug: finalSlug,
        description: input.description ?? null,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.category_created",
      resourceType: "category",
      resourceId: created!.id,
      metadata: { name: created!.name, slug: created!.slug },
    });

    return created!;
  });
}

export async function updateAdminCategory(
  restaurantId: string,
  categoryId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = updateCategorySchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [updated] = await tx
      .update(categories)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, categoryId)))
      .returning();

    if (!updated) {
      throw new NotFoundError("Category not found");
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.category_updated",
      resourceType: "category",
      resourceId: updated.id,
      metadata: input,
    });

    return updated;
  });
}

export async function deleteAdminCategory(
  restaurantId: string,
  categoryId: string,
  actor: { userId: string; role: string },
  options?: { reassignToCategoryId?: string | null }
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [existing] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, categoryId)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Category not found");
    }

    const activeDishes = await tx
      .select({ id: dishes.id })
      .from(dishes)
      .where(
        and(
          eq(dishes.restaurantId, restaurantId),
          eq(dishes.categoryId, categoryId),
          isNull(dishes.deletedAt)
        )
      );

    let reassignedCount = 0;
    let deletedDishCount = 0;
    const targetCategoryId = options?.reassignToCategoryId ?? null;

    if (targetCategoryId) {
      if (targetCategoryId === categoryId) {
        throw new ValidationError("Cannot reassign dishes to the category being removed");
      }
      const [targetCat] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, targetCategoryId)))
        .limit(1);

      if (!targetCat) {
        throw new ValidationError("Replacement category does not belong to this restaurant");
      }

      const moved = await tx
        .update(dishes)
        .set({ categoryId: targetCat.id, updatedAt: new Date() })
        .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.categoryId, categoryId)))
        .returning({ id: dishes.id });
      reassignedCount = moved.length;
    } else {
      if (activeDishes.length > 0) {
        const now = new Date();
        const archived = await tx
          .update(dishes)
          .set({
            deletedAt: now,
            isAvailable: false,
            updatedAt: now,
          })
          .where(
            and(
              eq(dishes.restaurantId, restaurantId),
              eq(dishes.categoryId, categoryId),
              isNull(dishes.deletedAt)
            )
          )
          .returning({ id: dishes.id });
        deletedDishCount = archived.length;
      }

      const anyDishRefs = await tx
        .select({ id: dishes.id })
        .from(dishes)
        .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.categoryId, categoryId)))
        .limit(1);

      if (anyDishRefs.length > 0) {
        const [fallbackCat] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.restaurantId, restaurantId), ne(categories.id, categoryId)))
          .orderBy(asc(categories.sortOrder), asc(categories.name))
          .limit(1);

        if (!fallbackCat) {
          throw new ConflictError(
            "Create another category before removing the last category that holds dish history"
          );
        }

        await tx
          .update(dishes)
          .set({ categoryId: fallbackCat.id, updatedAt: new Date() })
          .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.categoryId, categoryId)));
      }
    }

    await tx
      .update(coupons)
      .set({
        applicableCategoryIds: sql`array_remove(${coupons.applicableCategoryIds}, ${categoryId}::uuid)`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(coupons.restaurantId, restaurantId),
          sql`${coupons.applicableCategoryIds} IS NOT NULL`
        )
      );

    const [deleted] = await tx
      .delete(categories)
      .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, categoryId)))
      .returning({ id: categories.id, name: categories.name });

    if (!deleted) {
      throw new NotFoundError("Category not found");
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.category_deleted",
      resourceType: "category",
      resourceId: deleted.id,
      metadata: {
        name: deleted.name,
        deletedDishCount,
        reassignedDishCount: reassignedCount,
        reassignToCategoryId: targetCategoryId,
      },
    });

    return {
      ...deleted,
      deletedDishCount,
      reassignedDishCount: reassignedCount,
    };
  });
}

export const dishInputSchema = z.object({
  categoryId: z.string().uuid("Valid category is required"),
  name: z.string().trim().min(2, "Dish name must be at least 2 characters").max(160),
  description: z.string().trim().max(1000).nullable().optional(),
  priceMinor: z.coerce.number().int().min(0, "Price must be >= 0").max(10_000_000),
  discountedPriceMinor: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  costPriceMinor: z.coerce.number().int().min(0).max(10_000_000).nullable().optional(),
  imageKey: z.string().trim().max(512).nullable().optional(),
  prepMinutes: z.coerce.number().int().min(1).max(240).default(15),
  calories: z.coerce.number().int().min(0).max(5000).nullable().optional(),
  spiceLevel: z.coerce.number().int().min(0).max(5).default(1),
  dietaryTags: z.array(z.string().trim().min(1).max(40)).default([]),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  isFeatured: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  trackInventory: z.boolean().default(true),
  stockQuantity: z.coerce.number().int().min(0).max(100_000).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
  autoDisableOnZero: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(10),
});

export const dishUpdateSchema = dishInputSchema.partial();

export async function createAdminDish(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = dishInputSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [cat] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, input.categoryId)))
      .limit(1);
    if (!cat) {
      throw new ValidationError("Selected category does not belong to this restaurant");
    }

    const baseSlug = slugify(input.name);
    const existingSlug = await tx
      .select({ id: dishes.id })
      .from(dishes)
      .where(
        and(
          eq(dishes.restaurantId, restaurantId),
          eq(dishes.slug, baseSlug),
          isNull(dishes.deletedAt)
        )
      )
      .limit(1);

    const slug = existingSlug[0]
      ? `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`
      : baseSlug;

    const initialStock = input.stockQuantity ?? (input.trackInventory ? 25 : 0);
    const autoDisable = input.autoDisableOnZero ?? true;
    const effectiveAvailable =
      input.trackInventory && autoDisable && initialStock <= 0
        ? false
        : input.isAvailable;

    const effectiveDiscounted =
      input.discountedPriceMinor !== undefined &&
      input.discountedPriceMinor !== null &&
      input.discountedPriceMinor <= input.priceMinor
        ? input.discountedPriceMinor
        : null;

    const [created] = await tx
      .insert(dishes)
      .values({
        restaurantId,
        categoryId: input.categoryId,
        name: input.name,
        slug,
        description: input.description ?? null,
        priceMinor: input.priceMinor,
        discountedPriceMinor: effectiveDiscounted,
        costPriceMinor: input.costPriceMinor ?? null,
        imageKey: input.imageKey ?? null,
        prepMinutes: input.prepMinutes,
        calories: input.calories ?? null,
        spiceLevel: input.spiceLevel,
        dietaryTags: input.dietaryTags,
        allergens: input.allergens,
        isFeatured: input.isFeatured,
        isAvailable: effectiveAvailable,
        trackInventory: input.trackInventory,
        sortOrder: input.sortOrder,
      })
      .returning();

    if (input.trackInventory || input.stockQuantity !== undefined) {
      await tx.insert(dishInventory).values({
        dishId: created!.id,
        restaurantId,
        stockQuantity: initialStock,
        lowStockThreshold: input.lowStockThreshold ?? 5,
        autoDisableOnZero: autoDisable,
      });

      if (initialStock > 0) {
        await tx.insert(inventoryMovements).values({
          restaurantId,
          dishId: created!.id,
          delta: initialStock,
          balanceAfter: initialStock,
          reason: "restock",
          note: "Initial dish stock",
          createdBy: actor.userId,
        });
      }
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.dish_created",
      resourceType: "dish",
      resourceId: created!.id,
      metadata: { name: created!.name, priceMinor: created!.priceMinor, stockQuantity: initialStock },
    });

    return created!;
  });
}

export async function updateAdminDish(
  restaurantId: string,
  dishId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = dishUpdateSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(dishes)
      .where(
        and(
          eq(dishes.restaurantId, restaurantId),
          eq(dishes.id, dishId),
          isNull(dishes.deletedAt)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError("Dish not found");
    }

    if (input.categoryId) {
      const [cat] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.restaurantId, restaurantId), eq(categories.id, input.categoryId)))
        .limit(1);
      if (!cat) {
        throw new ValidationError("Category not found");
      }
    }

    const nextTrackInventory = input.trackInventory ?? existing.trackInventory;
    let nextAvailable = input.isAvailable ?? existing.isAvailable;

    if (input.stockQuantity !== undefined || input.lowStockThreshold !== undefined || input.autoDisableOnZero !== undefined || nextTrackInventory) {
      const lockedInv = await tx.execute<{
        stock_quantity: number;
        low_stock_threshold: number;
        auto_disable_on_zero: boolean;
      }>(sql`
        SELECT stock_quantity, low_stock_threshold, auto_disable_on_zero
        FROM public.dish_inventory
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND dish_id = ${dishId}::pg_catalog.uuid
        FOR UPDATE
      `);

      const currentInv = lockedInv.rows[0];
      const nextStock = input.stockQuantity ?? currentInv?.stock_quantity ?? 0;
      const nextThreshold = input.lowStockThreshold ?? currentInv?.low_stock_threshold ?? 5;
      const nextAutoDisable = input.autoDisableOnZero ?? currentInv?.auto_disable_on_zero ?? true;

      if (currentInv) {
        await tx
          .update(dishInventory)
          .set({
            stockQuantity: nextStock,
            lowStockThreshold: nextThreshold,
            autoDisableOnZero: nextAutoDisable,
            updatedAt: new Date(),
          })
          .where(and(eq(dishInventory.restaurantId, restaurantId), eq(dishInventory.dishId, dishId)));

        if (input.stockQuantity !== undefined && input.stockQuantity !== currentInv.stock_quantity) {
          await tx.insert(inventoryMovements).values({
            restaurantId,
            dishId,
            delta: input.stockQuantity - currentInv.stock_quantity,
            balanceAfter: input.stockQuantity,
            reason: input.stockQuantity > currentInv.stock_quantity ? "restock" : "manual_adjust",
            note: "Updated via Dish editor",
            createdBy: actor.userId,
          });
        }
      } else if (nextTrackInventory || input.stockQuantity !== undefined) {
        await tx.insert(dishInventory).values({
          dishId,
          restaurantId,
          stockQuantity: nextStock,
          lowStockThreshold: nextThreshold,
          autoDisableOnZero: nextAutoDisable,
        });
      }

      if (nextTrackInventory && nextAutoDisable && nextStock <= 0) {
        nextAvailable = false;
      }
    }

    const nextPrice = input.priceMinor ?? existing.priceMinor;
    const nextDiscounted =
      input.discountedPriceMinor === undefined
        ? existing.discountedPriceMinor
        : input.discountedPriceMinor;
    if (nextDiscounted !== null && nextDiscounted > nextPrice) {
      throw new ValidationError("Discounted price cannot exceed base price");
    }

    const [updated] = await tx
      .update(dishes)
      .set({
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
        ...(input.discountedPriceMinor !== undefined
          ? { discountedPriceMinor: nextDiscounted }
          : {}),
        ...(input.costPriceMinor !== undefined ? { costPriceMinor: input.costPriceMinor } : {}),
        ...(input.imageKey !== undefined ? { imageKey: input.imageKey } : {}),
        ...(input.prepMinutes !== undefined ? { prepMinutes: input.prepMinutes } : {}),
        ...(input.calories !== undefined ? { calories: input.calories } : {}),
        ...(input.spiceLevel !== undefined ? { spiceLevel: input.spiceLevel } : {}),
        ...(input.dietaryTags !== undefined ? { dietaryTags: input.dietaryTags } : {}),
        ...(input.allergens !== undefined ? { allergens: input.allergens } : {}),
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        isAvailable: nextAvailable,
        trackInventory: nextTrackInventory,
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.id, dishId)))
      .returning();

    if (!updated) {
      throw new ConflictError("Dish update failed");
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.dish_updated",
      resourceType: "dish",
      resourceId: updated.id,
      metadata: { name: updated.name, priceMinor: updated.priceMinor, isAvailable: updated.isAvailable },
    });

    return updated;
  });
}

export async function deleteAdminDish(
  restaurantId: string,
  dishId: string,
  actor: { userId: string; role: string }
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [deleted] = await tx
      .update(dishes)
      .set({
        deletedAt: new Date(),
        isAvailable: false,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(dishes.restaurantId, restaurantId),
          eq(dishes.id, dishId),
          isNull(dishes.deletedAt)
        )
      )
      .returning({ id: dishes.id, name: dishes.name });

    if (!deleted) {
      throw new NotFoundError("Dish not found");
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "catalog.dish_deleted",
      resourceType: "dish",
      resourceId: deleted.id,
      metadata: { name: deleted.name },
    });

    return deleted;
  });
}
