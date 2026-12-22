import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction, type TenantTransaction } from "@/db";
import {
  couponRedemptions,
  customerProfiles,
  deliveryAssignments,
  deliveryLocations,
  diningTables,
  dishModifierGroups,
  dishVariants,
  dishes,
  inventoryMovements,
  modifierGroups,
  modifierOptions,
  orderItemModifiers,
  orderItems,
  orderStatusEvents,
  orders,
  outboxEvents,
  payments,
  restaurantMembers,
  restaurantSettings,
  tableSessions,
  user,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { validateCouponInTx } from "@/modules/coupons/service";
import { resolveRazorpayMerchantConfig } from "@/modules/payments/service";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { emitRealtimeEvent } from "@/modules/realtime/emitter";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "served"
  | "out_for_delivery"
  | "completed"
  | "cancelled";

export const ORDER_STATUS_ALIASES: Record<string, OrderStatus> = {
  ORDER_RECEIVED: "pending",
  ACCEPTED: "confirmed",
  PREPARING: "preparing",
  READY: "ready",
  SERVED: "served",
  OUT_FOR_DELIVERY: "out_for_delivery",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
  pending: "pending",
  confirmed: "confirmed",
  preparing: "preparing",
  ready: "ready",
  served: "served",
  out_for_delivery: "out_for_delivery",
  completed: "completed",
  cancelled: "cancelled",
};

export function normalizeOrderStatus(raw: string): OrderStatus {
  const mapped = ORDER_STATUS_ALIASES[raw] ?? ORDER_STATUS_ALIASES[raw.toUpperCase()];
  if (!mapped) {
    throw new ValidationError(`Unsupported order status '${raw}'`);
  }
  return mapped;
}

export type DeliveryStatus =
  | "unassigned"
  | "assigned"
  | "picked_up"
  | "on_the_way"
  | "in_transit"
  | "arriving_soon"
  | "delivered";

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["served", "out_for_delivery", "completed", "cancelled"],
  served: ["completed", "cancelled"],
  out_for_delivery: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export interface OrderItemDTO {
  id: string;
  dishId: string | null;
  dishName: string;
  variantName: string | null;
  unitBasePriceMinor: number;
  unitModifiersTotalMinor: number;
  quantity: number;
  lineTotalMinor: number;
  specialInstructions: string | null;
  modifiers: Array<{
    groupName: string;
    optionName: string;
    priceDeltaMinor: number;
  }>;
}

export interface OrderDetailDTO {
  id: string;
  orderNumber: string;
  orderType: "dine_in" | "takeaway" | "delivery";
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  couponCode: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  tableSessionId: string | null;
  tableNumber: string | null;
  deliveryAddress: {
    line1: string;
    line2?: string;
    city: string;
    state?: string;
    postalCode: string;
    landmark?: string;
  } | null;
  specialInstructions: string | null;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  assignedStaffPhone?: string | null;
  deliveryStatus: string | null;
  deliveryAssignment?: {
    id: string;
    status: string;
    partnerMemberId: string;
    partnerName: string;
    partnerPhone: string;
    assignedAtIso: string;
    pickedUpAtIso: string | null;
    deliveredAtIso: string | null;
    codExpectedMinor: number;
    codCollectedMinor: number;
    latestLocation: {
      latitude: number;
      longitude: number;
      accuracyMeters: number | null;
      recordedAtIso: string;
    } | null;
  } | null;
  estimatedReadyAtIso: string | null;
  acceptedAtIso: string | null;
  preparingAtIso: string | null;
  readyAtIso: string | null;
  dispatchedAtIso: string | null;
  deliveredAtIso: string | null;
  completedAtIso: string | null;
  cancelledAtIso: string | null;
  cancellationReason: string | null;
  createdAtIso: string;
  items: OrderItemDTO[];
  events: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: OrderStatus;
    actorRole: string;
    note: string | null;
    createdAtIso: string;
  }>;
  customerCancelGraceSeconds?: number;
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9+]/g, "");
}

function phonesMatch(a: string, b: string): boolean {
  const na = normalizePhone(a).replace(/^\+?91/, "");
  const nb = normalizePhone(b).replace(/^\+?91/, "");
  return na.length >= 6 && na === nb;
}

export const placeOrderSchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
    orderType: z.enum(["dine_in", "takeaway", "delivery"]),
    paymentMethod: z
      .enum(["cash_on_delivery", "pay_at_counter", "card_online", "cash", "upi"])
      .default("pay_at_counter"),
    diningTableId: z.string().uuid().nullable().optional(),
    tableNumber: z.string().trim().max(32).nullable().optional(),
    qrToken: z.string().trim().max(64).nullable().optional(),
    customerName: z.string().trim().min(2, "Full name is required").max(120),
    customerPhone: z
      .string()
      .trim()
      .min(7, "Valid phone number is required")
      .max(32),
    customerEmail: z.string().trim().email("Valid email is required").max(255).optional().or(z.literal("")),
    deliveryAddress: z
      .object({
        line1: z.string().trim().min(4, "Street address is required").max(255),
        line2: z.string().trim().max(255).optional(),
        city: z.string().trim().min(2, "City is required").max(100),
        state: z.string().trim().max(100).optional(),
        postalCode: z.string().trim().min(4, "Postal code is required").max(32),
        landmark: z.string().trim().max(200).optional(),
      })
      .nullable()
      .optional(),
    specialInstructions: z.string().trim().max(500).optional(),
    couponCode: z.string().trim().max(40).optional(),
    items: z
      .array(
        z.object({
          dishId: z.string().uuid("Valid dishId required"),
          variantId: z.string().uuid().nullable().optional(),
          modifierOptionIds: z.array(z.string().uuid()).default([]),
          quantity: z.coerce.number().int().min(1).max(50),
          specialInstructions: z.string().trim().max(300).optional(),
        })
      )
      .min(1, "Your cart is empty")
      .max(50),
  })
  .superRefine((val, ctx) => {
    if (val.orderType === "delivery" && !val.deliveryAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["deliveryAddress"],
        message: "Delivery address is required for delivery orders",
      });
    }
    if (val.orderType === "delivery" && val.paymentMethod === "pay_at_counter") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentMethod"],
        message: "Pay at Counter is only available for dine-in and takeaway orders",
      });
    }
    if (val.orderType !== "delivery" && val.paymentMethod === "cash_on_delivery") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["paymentMethod"],
        message: "Cash on Delivery is only available for delivery orders",
      });
    }
  });

async function hydrateOrderDetails(
  tx: TenantTransaction,
  restaurantId: string,
  orderRows: Array<typeof orders.$inferSelect>,
  includeEvents = true
): Promise<OrderDetailDTO[]> {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((o) => o.id);

  const itemRows = await tx
    .select()
    .from(orderItems)
    .where(and(eq(orderItems.restaurantId, restaurantId), inArray(orderItems.orderId, orderIds)))
    .orderBy(asc(orderItems.createdAt));

  const itemIds = itemRows.map((i) => i.id);
  const modRows =
    itemIds.length > 0
      ? await tx
          .select()
          .from(orderItemModifiers)
          .where(
            and(
              eq(orderItemModifiers.restaurantId, restaurantId),
              inArray(orderItemModifiers.orderItemId, itemIds)
            )
          )
      : [];

  const modsByItem = new Map<string, OrderItemDTO["modifiers"]>();
  for (const m of modRows) {
    const arr = modsByItem.get(m.orderItemId) ?? [];
    arr.push({
      groupName: m.groupNameSnapshot,
      optionName: m.optionNameSnapshot,
      priceDeltaMinor: m.priceDeltaMinor,
    });
    modsByItem.set(m.orderItemId, arr);
  }

  const itemsByOrder = new Map<string, OrderItemDTO[]>();
  for (const i of itemRows) {
    const arr = itemsByOrder.get(i.orderId) ?? [];
    arr.push({
      id: i.id,
      dishId: i.dishId,
      dishName: i.dishNameSnapshot,
      variantName: i.variantNameSnapshot,
      unitBasePriceMinor: i.unitBasePriceMinor,
      unitModifiersTotalMinor: i.unitModifiersTotalMinor,
      quantity: i.quantity,
      lineTotalMinor: i.lineTotalMinor,
      specialInstructions: i.specialInstructions,
      modifiers: modsByItem.get(i.id) ?? [],
    });
    itemsByOrder.set(i.orderId, arr);
  }

  const eventsByOrder = new Map<string, OrderDetailDTO["events"]>();
  if (includeEvents) {
    const eventRows = await tx
      .select()
      .from(orderStatusEvents)
      .where(
        and(
          eq(orderStatusEvents.restaurantId, restaurantId),
          inArray(orderStatusEvents.orderId, orderIds)
        )
      )
      .orderBy(asc(orderStatusEvents.createdAt));

    for (const ev of eventRows) {
      const arr = eventsByOrder.get(ev.orderId) ?? [];
      arr.push({
        id: ev.id,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus as OrderStatus,
        actorRole: ev.actorRole,
        note: ev.note,
        createdAtIso: ev.createdAt.toISOString(),
      });
      eventsByOrder.set(ev.orderId, arr);
    }
  }

  const assignmentRows = await tx
    .select()
    .from(deliveryAssignments)
    .where(
      and(
        eq(deliveryAssignments.restaurantId, restaurantId),
        inArray(deliveryAssignments.orderId, orderIds)
      )
    );
  const assignmentByOrder = new Map(assignmentRows.map((a) => [a.orderId, a]));

  const locByOrder = new Map<
    string,
    { latitude: number; longitude: number; accuracyMeters: number | null; recordedAtIso: string }
  >();
  if (assignmentRows.length > 0) {
    const locRows = await tx
      .select()
      .from(deliveryLocations)
      .where(
        and(
          eq(deliveryLocations.restaurantId, restaurantId),
          inArray(deliveryLocations.orderId, orderIds)
        )
      )
      .orderBy(desc(deliveryLocations.recordedAt));
    for (const loc of locRows) {
      if (!locByOrder.has(loc.orderId)) {
        locByOrder.set(loc.orderId, {
          latitude: Number(loc.latitude),
          longitude: Number(loc.longitude),
          accuracyMeters: loc.accuracyMeters,
          recordedAtIso: loc.recordedAt.toISOString(),
        });
      }
    }
  }

  return orderRows.map((o) => {
    const assignment = assignmentByOrder.get(o.id);
    const latestLoc = locByOrder.get(o.id) ?? null;
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      orderType: o.orderType,
      status: o.status as OrderStatus,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      subtotalMinor: o.subtotalMinor,
      discountMinor: o.discountMinor,
      taxMinor: o.taxMinor,
      serviceChargeMinor: o.serviceChargeMinor,
      deliveryFeeMinor: o.deliveryFeeMinor,
      totalMinor: o.totalMinor,
      couponCode: o.couponCodeSnapshot,
      customerName: o.customerNameSnapshot,
      customerPhone: o.customerPhoneSnapshot,
      customerEmail: o.customerEmailSnapshot,
      tableSessionId: o.tableSessionId ?? null,
      tableNumber: o.tableNumberSnapshot,
      deliveryAddress: (o.deliveryAddressSnapshot as OrderDetailDTO["deliveryAddress"]) ?? null,
      specialInstructions: o.specialInstructions,
      assignedStaffId: o.assignedStaffId,
      assignedStaffName: assignment?.partnerNameSnapshot ?? o.assignedStaffNameSnapshot,
      assignedStaffPhone: assignment?.partnerPhoneSnapshot ?? null,
      deliveryStatus: assignment?.status ?? o.deliveryStatus,
      deliveryAssignment: assignment
        ? {
            id: assignment.id,
            status: assignment.status,
            partnerMemberId: assignment.partnerMemberId,
            partnerName: assignment.partnerNameSnapshot,
            partnerPhone: assignment.partnerPhoneSnapshot,
            assignedAtIso: assignment.assignedAt.toISOString(),
            pickedUpAtIso: assignment.pickedUpAt?.toISOString() ?? null,
            deliveredAtIso: assignment.deliveredAt?.toISOString() ?? null,
            codExpectedMinor: assignment.codExpectedMinor,
            codCollectedMinor: assignment.codCollectedMinor,
            latestLocation: latestLoc,
          }
        : null,
      estimatedReadyAtIso: o.estimatedReadyAt?.toISOString() ?? null,
      acceptedAtIso: o.acceptedAt?.toISOString() ?? null,
      preparingAtIso: o.preparingAt?.toISOString() ?? null,
      readyAtIso: o.readyAt?.toISOString() ?? null,
      dispatchedAtIso: o.dispatchedAt?.toISOString() ?? null,
      deliveredAtIso: o.deliveredAt?.toISOString() ?? null,
      completedAtIso: o.completedAt?.toISOString() ?? null,
      cancelledAtIso: o.cancelledAt?.toISOString() ?? null,
      cancellationReason: o.cancellationReason,
      createdAtIso: o.createdAt.toISOString(),
      items: itemsByOrder.get(o.id) ?? [],
      events: eventsByOrder.get(o.id) ?? [],
    };
  });
}

export async function placeOrder(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string | null; role: Role; headerIdempotencyKey?: string | null }
): Promise<{
  order: OrderDetailDTO;
  trackingToken: string | null;
  idempotentReplay: boolean;
}> {
  const input = placeOrderSchema.parse(rawInput);
  const idempotencyKey =
    actor.headerIdempotencyKey?.trim() ||
    input.idempotencyKey?.trim() ||
    crypto.randomUUID();

  // Only allow configured payment methods; never fake live online gateway confirmation
  const razorpayCfg = await resolveRazorpayMerchantConfig(restaurantId);
  const onlineConfigured = razorpayCfg.isConfigured;

  if (input.paymentMethod === "card_online" && !onlineConfigured) {
    throw new ValidationError(
      "Online card payments are not configured yet. Configure Razorpay keys in Admin → Settings or choose Cash on Delivery / Pay at Counter."
    );
  }

  const txResult = await withTenantTransaction(restaurantId, async (tx) => {
    // 1. Idempotency replay guard (prevents duplicate order + double stock deduction)
    const [existingOrder] = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.restaurantId, restaurantId),
          eq(orders.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);

    if (existingOrder) {
      const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [existingOrder], true);
      return { order: hydrated!, trackingToken: null, idempotentReplay: true };
    }

    // 2. Lock restaurant_settings row to get authoritative rules & generate sequential order number
    const lockedSettingsRes = await tx.execute<{
      tax_rate_bps: number;
      tax_inclusive: boolean;
      service_charge_bps: number;
      delivery_fee_minor: number;
      min_delivery_order_minor: number;
      free_delivery_threshold_minor: number | null;
      estimated_prep_minutes: number;
      accepting_orders: boolean;
      kitchen_busy_mode: boolean;
      busy_extra_minutes: number;
      enabled_order_types: string[];
      auto_accept_orders: boolean;
      allow_guest_checkout: boolean;
      customer_cancel_grace_seconds: number;
      next_order_seq: string;
    }>(sql`
      UPDATE public.restaurant_settings
      SET next_order_seq = next_order_seq + 1,
          updated_at = pg_catalog.now()
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
      RETURNING tax_rate_bps, tax_inclusive, service_charge_bps, delivery_fee_minor,
                min_delivery_order_minor, free_delivery_threshold_minor, estimated_prep_minutes,
                accepting_orders, kitchen_busy_mode, busy_extra_minutes, enabled_order_types,
                auto_accept_orders, allow_guest_checkout, customer_cancel_grace_seconds,
                next_order_seq::pg_catalog.text AS next_order_seq
    `);

    const settingsRow = lockedSettingsRes.rows[0];
    if (!settingsRow) {
      throw new NotFoundError("Restaurant settings missing");
    }
    if (!settingsRow.accepting_orders) {
      throw new ConflictError("The restaurant is currently paused and not accepting new orders");
    }
    if (!settingsRow.allow_guest_checkout && !actor.userId) {
      throw new ForbiddenError("Please sign in to place an order");
    }

    const enabledTypes = Array.isArray(settingsRow.enabled_order_types)
      ? settingsRow.enabled_order_types
      : ["dine_in", "takeaway", "delivery"];
    if (!enabledTypes.includes(input.orderType)) {
      throw new ValidationError(`Order type '${input.orderType}' is currently disabled`);
    }

    // Validate dining table & attach persistent table session for dine_in
    let resolvedTableId: string | null = null;
    let tableSessionId: string | null = null;
    let tableNumberSnapshot: string | null = null;

    if (input.orderType === "dine_in" && (input.diningTableId || input.tableNumber)) {
      const [tbl] = await tx
        .select()
        .from(diningTables)
        .where(
          and(
            eq(diningTables.restaurantId, restaurantId),
            input.diningTableId
              ? eq(diningTables.id, input.diningTableId)
              : eq(diningTables.tableNumber, input.tableNumber!.trim().toUpperCase()),
            eq(diningTables.isActive, true)
          )
        )
        .limit(1);

      if (!tbl || tbl.status === "reserved") {
        throw new ValidationError("Selected dining table is not available for ordering");
      }
      if (input.qrToken && tbl.qrToken !== input.qrToken) {
        throw new ValidationError("Invalid dining table QR token");
      }

      resolvedTableId = tbl.id;
      tableNumberSnapshot = tbl.tableNumber;

      // Reuse active unpaid table session if open so guests can place multiple rounds!
      const lockedSessRes = await tx.execute<{ id: string }>(sql`
        SELECT id FROM public.table_sessions
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND dining_table_id = ${tbl.id}::pg_catalog.uuid
          AND status IN ('open', 'bill_requested', 'partially_paid')
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `);

      if (lockedSessRes.rows[0]) {
        tableSessionId = lockedSessRes.rows[0].id;
      } else {
        const sessionToken = crypto.randomBytes(16).toString("hex");
        const sessionCode = `TBL-${tbl.tableNumber.replace(/[^A-Z0-9]/gi, "")}-${Date.now().toString().slice(-4)}`;
        const [newSess] = await tx
          .insert(tableSessions)
          .values({
            restaurantId,
            diningTableId: tbl.id,
            tableNumberSnapshot: tbl.tableNumber,
            sessionCode,
            sessionTokenHash: hashToken(sessionToken),
            guestName: input.customerName,
            guestPhone: input.customerPhone,
            guestUserId: actor.userId,
            status: "open",
            totalAmountMinor: 0,
            paidAmountMinor: 0,
          })
          .returning({ id: tableSessions.id });
        tableSessionId = newSess!.id;
      }
    }

    // 3. Deterministic lock order on dishes + dish_inventory to avoid deadlocks
    const uniqueDishIds = Array.from(new Set(input.items.map((i) => i.dishId))).sort();
    const qtyByDish = new Map<string, number>();
    for (const item of input.items) {
      qtyByDish.set(item.dishId, (qtyByDish.get(item.dishId) ?? 0) + item.quantity);
    }

    const dishIdParams = sql.join(
      uniqueDishIds.map((id) => sql`${id}::pg_catalog.uuid`),
      sql`, `
    );

    const lockedDishesRes = await tx.execute<{
      id: string;
      category_id: string;
      name: string;
      price_minor: number;
      discounted_price_minor: number | null;
      prep_minutes: number;
      is_available: boolean;
      track_inventory: boolean;
      deleted_at: Date | null;
    }>(sql`
      SELECT id, category_id, name, price_minor, discounted_price_minor, prep_minutes, is_available, track_inventory, deleted_at
      FROM public.dishes
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id IN (${dishIdParams})
      ORDER BY id ASC
      FOR UPDATE
    `);

    const dishMap = new Map(lockedDishesRes.rows.map((d) => [d.id, d]));

    const lockedInvRes = await tx.execute<{
      dish_id: string;
      stock_quantity: number;
      auto_disable_on_zero: boolean;
    }>(sql`
      SELECT dish_id, stock_quantity, auto_disable_on_zero
      FROM public.dish_inventory
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND dish_id IN (${dishIdParams})
      ORDER BY dish_id ASC
      FOR UPDATE
    `);

    const invMap = new Map(lockedInvRes.rows.map((inv) => [inv.dish_id, inv]));

    // Validate availability & stock per unique dish
    for (const dishId of uniqueDishIds) {
      const dish = dishMap.get(dishId);
      if (!dish || dish.deleted_at !== null) {
        throw new NotFoundError("One or more selected dishes no longer exist");
      }
      if (!dish.is_available) {
        throw new ConflictError(`'${dish.name}' is currently unavailable`);
      }
      const requestedQty = qtyByDish.get(dishId) ?? 0;
      if (dish.track_inventory) {
        const inv = invMap.get(dishId);
        const availableStock = inv?.stock_quantity ?? 0;
        if (availableStock < requestedQty) {
          throw new ConflictError(
            availableStock === 0
              ? `'${dish.name}' is out of stock`
              : `Only ${availableStock} left of '${dish.name}'`
          );
        }
      }
    }

    // Load variants & modifiers for requested dishes
    const variantRows = await tx
      .select()
      .from(dishVariants)
      .where(
        and(
          eq(dishVariants.restaurantId, restaurantId),
          inArray(dishVariants.dishId, uniqueDishIds),
          eq(dishVariants.isAvailable, true)
        )
      );
    const variantMap = new Map(variantRows.map((v) => [v.id, v]));

    const dishModLinks = await tx
      .select()
      .from(dishModifierGroups)
      .where(
        and(
          eq(dishModifierGroups.restaurantId, restaurantId),
          inArray(dishModifierGroups.dishId, uniqueDishIds)
        )
      );
    const modGroupRows = await tx
      .select()
      .from(modifierGroups)
      .where(eq(modifierGroups.restaurantId, restaurantId));
    const modGroupMap = new Map(modGroupRows.map((g) => [g.id, g]));

    const modOptionRows = await tx
      .select()
      .from(modifierOptions)
      .where(
        and(
          eq(modifierOptions.restaurantId, restaurantId),
          eq(modifierOptions.isAvailable, true)
        )
      );
    const modOptionMap = new Map(modOptionRows.map((o) => [o.id, o]));

    // 4. Authoritative server-side line item & pricing calculation
    let subtotalMinor = 0;
    let maxPrepMinutes = settingsRow.estimated_prep_minutes;

    const preparedItems: Array<{
      dishId: string;
      categoryId: string;
      variantId: string | null;
      dishNameSnapshot: string;
      variantNameSnapshot: string | null;
      unitBasePriceMinor: number;
      unitModifiersTotalMinor: number;
      quantity: number;
      lineTotalMinor: number;
      specialInstructions: string | null;
      modifiers: Array<{
        modifierGroupId: string;
        modifierOptionId: string;
        groupNameSnapshot: string;
        optionNameSnapshot: string;
        priceDeltaMinor: number;
      }>;
    }> = [];

    for (const reqItem of input.items) {
      const dish = dishMap.get(reqItem.dishId)!;
      maxPrepMinutes = Math.max(maxPrepMinutes, dish.prep_minutes);

      let variantNameSnapshot: string | null = null;
      let variantDelta = 0;
      if (reqItem.variantId) {
        const variant = variantMap.get(reqItem.variantId);
        if (!variant || variant.dishId !== dish.id) {
          throw new ValidationError(`Invalid variant selected for '${dish.name}'`);
        }
        variantNameSnapshot = variant.name;
        variantDelta = variant.priceDeltaMinor;
      }

      const allowedGroupsForDish = new Set(
        dishModLinks.filter((l) => l.dishId === dish.id).map((l) => l.modifierGroupId)
      );

      const selectedByGroup = new Map<string, number>();
      let unitModifiersTotalMinor = 0;
      const itemMods: typeof preparedItems[number]["modifiers"] = [];

      for (const optId of Array.from(new Set(reqItem.modifierOptionIds))) {
        const opt = modOptionMap.get(optId);
        if (!opt || !allowedGroupsForDish.has(opt.groupId)) {
          throw new ValidationError(`Invalid modifier selected for '${dish.name}'`);
        }
        const grp = modGroupMap.get(opt.groupId)!;
        selectedByGroup.set(grp.id, (selectedByGroup.get(grp.id) ?? 0) + 1);
        unitModifiersTotalMinor += opt.priceDeltaMinor;
        itemMods.push({
          modifierGroupId: grp.id,
          modifierOptionId: opt.id,
          groupNameSnapshot: grp.name,
          optionNameSnapshot: opt.name,
          priceDeltaMinor: opt.priceDeltaMinor,
        });
      }

      for (const grpId of allowedGroupsForDish) {
        const grp = modGroupMap.get(grpId);
        if (!grp) continue;
        const count = selectedByGroup.get(grpId) ?? 0;
        if (grp.isRequired && count < Math.max(1, grp.minSelect)) {
          throw new ValidationError(`Please select '${grp.name}' for '${dish.name}'`);
        }
        if (count < grp.minSelect || count > grp.maxSelect) {
          throw new ValidationError(`Invalid selection count for '${grp.name}' on '${dish.name}'`);
        }
      }

      const effectiveUnitPrice =
        dish.discounted_price_minor !== null && dish.discounted_price_minor < dish.price_minor
          ? dish.discounted_price_minor
          : dish.price_minor;
      const unitBasePriceMinor = effectiveUnitPrice + variantDelta;
      const lineTotalMinor = (unitBasePriceMinor + unitModifiersTotalMinor) * reqItem.quantity;
      subtotalMinor += lineTotalMinor;

      preparedItems.push({
        dishId: dish.id,
        categoryId: dish.category_id,
        variantId: reqItem.variantId ?? null,
        dishNameSnapshot: dish.name,
        variantNameSnapshot,
        unitBasePriceMinor,
        unitModifiersTotalMinor,
        quantity: reqItem.quantity,
        lineTotalMinor,
        specialInstructions: reqItem.specialInstructions ?? null,
        modifiers: itemMods,
      });
    }

    if (
      input.orderType === "delivery" &&
      subtotalMinor < settingsRow.min_delivery_order_minor
    ) {
      const minRupees = (settingsRow.min_delivery_order_minor / 100).toFixed(2);
      throw new ValidationError(`Minimum order for delivery is ₹${minRupees}`);
    }

    let deliveryFeeMinor = 0;
    if (input.orderType === "delivery") {
      const freeThreshold = settingsRow.free_delivery_threshold_minor;
      deliveryFeeMinor =
        freeThreshold !== null && subtotalMinor >= freeThreshold
          ? 0
          : settingsRow.delivery_fee_minor;
    }

    // 5. Authoritative server-side coupon validation
    let discountMinor = 0;
    let validatedCouponId: string | null = null;
    let couponCodeSnapshot: string | null = null;
    if (input.couponCode && input.couponCode.trim().length > 0) {
      const validated = await validateCouponInTx(tx, restaurantId, {
        code: input.couponCode,
        subtotalMinor,
        userId: actor.userId,
        customerEmail: input.customerEmail || null,
        lockRow: true,
        items: preparedItems.map((pi) => ({
          dishId: pi.dishId,
          categoryId: pi.categoryId,
          lineTotalMinor: pi.lineTotalMinor,
        })),
      });
      discountMinor = validated.discountMinor;
      validatedCouponId = validated.couponId;
      couponCodeSnapshot = validated.code;
    }

    const taxableAmount = Math.max(0, subtotalMinor - discountMinor);
    const serviceChargeMinor = Math.round(
      (taxableAmount * settingsRow.service_charge_bps) / 10000
    );
    const taxMinor = settingsRow.tax_inclusive
      ? 0
      : Math.round(((taxableAmount + serviceChargeMinor) * settingsRow.tax_rate_bps) / 10000);
    const totalMinor = Math.max(
      0,
      taxableAmount + serviceChargeMinor + taxMinor + deliveryFeeMinor
    );

    // 6. Upsert customer profile
    const cleanEmail = input.customerEmail?.trim().toLowerCase() || null;
    let customerProfileId: string | null = null;

    if (actor.userId) {
      const [existingProf] = await tx
        .select()
        .from(customerProfiles)
        .where(
          and(
            eq(customerProfiles.restaurantId, restaurantId),
            eq(customerProfiles.userId, actor.userId)
          )
        )
        .limit(1);

      if (existingProf) {
        customerProfileId = existingProf.id;
        await tx
          .update(customerProfiles)
          .set({
            name: input.customerName,
            phone: input.customerPhone,
            email: cleanEmail ?? existingProf.email,
            totalOrders: existingProf.totalOrders + 1,
            totalSpentMinor: existingProf.totalSpentMinor + totalMinor,
            lastOrderAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(customerProfiles.restaurantId, restaurantId),
              eq(customerProfiles.id, existingProf.id)
            )
          );
      } else {
        const [createdProf] = await tx
          .insert(customerProfiles)
          .values({
            restaurantId,
            userId: actor.userId,
            name: input.customerName,
            email: cleanEmail,
            phone: input.customerPhone,
            totalOrders: 1,
            totalSpentMinor: totalMinor,
            lastOrderAt: new Date(),
          })
          .returning({ id: customerProfiles.id });
        customerProfileId = createdProf!.id;
      }
    } else {
      const [createdProf] = await tx
        .insert(customerProfiles)
        .values({
          restaurantId,
          userId: null,
          name: input.customerName,
          email: cleanEmail,
          phone: input.customerPhone,
          totalOrders: 1,
          totalSpentMinor: totalMinor,
          lastOrderAt: new Date(),
        })
        .returning({ id: customerProfiles.id });
      customerProfileId = createdProf!.id;
    }

    // 7. Create order & order items
    const orderNumber = `SG-${settingsRow.next_order_seq}`;
    const rawTrackingToken = crypto.randomBytes(24).toString("hex");
    const guestTrackingTokenHash = hashToken(rawTrackingToken);
    const initialStatus: OrderStatus = settingsRow.auto_accept_orders ? "confirmed" : "pending";
    const prepEtaMinutes =
      maxPrepMinutes + (settingsRow.kitchen_busy_mode ? settingsRow.busy_extra_minutes : 0);
    const estimatedReadyAt = new Date(Date.now() + prepEtaMinutes * 60_000);

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        restaurantId,
        orderNumber,
        idempotencyKey,
        customerProfileId,
        userId: actor.userId,
        guestTrackingTokenHash,
        orderType: input.orderType,
        diningTableId: resolvedTableId,
        tableSessionId,
        tableNumberSnapshot,
        status: initialStatus,
        paymentStatus: "unpaid",
        paymentMethod: input.paymentMethod,
        subtotalMinor,
        discountMinor,
        taxMinor,
        serviceChargeMinor,
        deliveryFeeMinor,
        totalMinor,
        couponCodeSnapshot,
        customerNameSnapshot: input.customerName,
        customerPhoneSnapshot: input.customerPhone,
        customerEmailSnapshot: cleanEmail,
        deliveryAddressSnapshot:
          input.orderType === "delivery" ? input.deliveryAddress : null,
        specialInstructions: input.specialInstructions ?? null,
        estimatedReadyAt,
        acceptedAt: initialStatus === "confirmed" ? new Date() : null,
        deliveryStatus: input.orderType === "delivery" ? "unassigned" : null,
      })
      .returning();

    const orderId = createdOrder!.id;

    for (const item of preparedItems) {
      const [insertedItem] = await tx
        .insert(orderItems)
        .values({
          restaurantId,
          orderId,
          dishId: item.dishId,
          variantId: item.variantId,
          dishNameSnapshot: item.dishNameSnapshot,
          variantNameSnapshot: item.variantNameSnapshot,
          unitBasePriceMinor: item.unitBasePriceMinor,
          unitModifiersTotalMinor: item.unitModifiersTotalMinor,
          quantity: item.quantity,
          lineTotalMinor: item.lineTotalMinor,
          specialInstructions: item.specialInstructions,
        })
        .returning({ id: orderItems.id });

      if (item.modifiers.length > 0) {
        await tx.insert(orderItemModifiers).values(
          item.modifiers.map((m) => ({
            restaurantId,
            orderItemId: insertedItem!.id,
            modifierGroupId: m.modifierGroupId,
            modifierOptionId: m.modifierOptionId,
            groupNameSnapshot: m.groupNameSnapshot,
            optionNameSnapshot: m.optionNameSnapshot,
            priceDeltaMinor: m.priceDeltaMinor,
          }))
        );
      }
    }

    // 8. Deduct inventory atomically & mark out-of-stock at zero
    for (const dishId of uniqueDishIds) {
      const dish = dishMap.get(dishId)!;
      if (!dish.track_inventory) continue;

      const qty = qtyByDish.get(dishId) ?? 0;
      const updatedInv = await tx.execute<{
        stock_quantity: number;
        auto_disable_on_zero: boolean;
      }>(sql`
        UPDATE public.dish_inventory
        SET stock_quantity = stock_quantity - ${qty},
            updated_at = pg_catalog.now()
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND dish_id = ${dishId}::pg_catalog.uuid
          AND stock_quantity >= ${qty}
        RETURNING stock_quantity, auto_disable_on_zero
      `);

      if (updatedInv.rows.length !== 1) {
        throw new ConflictError(`Insufficient stock for '${dish.name}'`);
      }

      const nextBalance = updatedInv.rows[0]!.stock_quantity;
      if (nextBalance === 0 && updatedInv.rows[0]!.auto_disable_on_zero) {
        await tx
          .update(dishes)
          .set({ isAvailable: false, updatedAt: new Date() })
          .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.id, dishId)));
      }

      await tx.insert(inventoryMovements).values({
        restaurantId,
        dishId,
        delta: -qty,
        balanceAfter: nextBalance,
        reason: "order_deduct",
        referenceOrderId: orderId,
        note: `Order ${orderNumber}`,
        createdBy: actor.userId,
      });
    }

    // 9. Atomically record coupon redemption if applied
    if (validatedCouponId) {
      const incRes = await tx.execute<{ id: string }>(sql`
        UPDATE public.coupons
        SET used_count = used_count + 1,
            updated_at = pg_catalog.now()
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND id = ${validatedCouponId}::pg_catalog.uuid
          AND (max_total_uses IS NULL OR used_count < max_total_uses)
        RETURNING id
      `);
      if (incRes.rows.length !== 1) {
        throw new ConflictError("Coupon usage limit reached during checkout");
      }

      await tx.insert(couponRedemptions).values({
        restaurantId,
        couponId: validatedCouponId,
        orderId,
        userId: actor.userId,
        customerEmail: cleanEmail,
        discountAppliedMinor: discountMinor,
      });
    }

    // Sync persistent dine-in table session cumulative bill & status
    if (tableSessionId && resolvedTableId) {
      await tx.execute(sql`
        UPDATE public.table_sessions
        SET total_amount_minor = total_amount_minor + ${totalMinor},
            status = CASE WHEN status = 'bill_requested' THEN 'open'::public.table_session_status_enum ELSE status END,
            updated_at = pg_catalog.now()
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND id = ${tableSessionId}::pg_catalog.uuid
      `);

      await tx
        .update(diningTables)
        .set({ status: "order_placed", updatedAt: new Date() })
        .where(and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.id, resolvedTableId)));
    }

    // 10. Create initial payment intent + order status timeline + outbox + audit
    await tx.insert(payments).values({
      restaurantId,
      orderId,
      tableSessionId,
      provider:
        input.paymentMethod === "card_online" ||
        (input.orderType === "delivery" && input.paymentMethod === "upi" && onlineConfigured)
          ? "razorpay"
          : "manual",
      idempotencyKey: `pay_${idempotencyKey}`,
      method: input.paymentMethod,
      paymentChannel: input.paymentMethod,
      amountMinor: totalMinor,
      currency: "INR",
      status: "unpaid",
    });

    await tx.insert(orderStatusEvents).values({
      restaurantId,
      orderId,
      fromStatus: null,
      toStatus: initialStatus,
      actorUserId: actor.userId,
      actorRole: actor.role,
      note:
        initialStatus === "confirmed"
          ? "Order placed and auto-confirmed"
          : "Order placed by customer",
    });

    const [outbox] = await tx
      .insert(outboxEvents)
      .values({
        restaurantId,
        aggregateType: "order",
        aggregateId: orderId,
        eventType: "order.placed",
        payload: {
          orderId,
          orderNumber,
          orderType: input.orderType,
          totalMinor,
        },
      })
      .returning({ id: outboxEvents.id });

    await tx.execute(
      sql`SELECT pg_catalog.pg_notify('outbox_events', ${String(outbox!.id)})`
    );

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "order.placed",
      resourceType: "order",
      resourceId: orderId,
      metadata: { orderNumber, totalMinor, orderType: input.orderType },
    });

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [createdOrder!], true);
    return {
      order: hydrated!,
      trackingToken: rawTrackingToken,
      idempotentReplay: false,
    };
  });

  if (!txResult.idempotentReplay) {
    const rooms = [
      `restaurant:${restaurantId}:admin`,
      `restaurant:${restaurantId}:kitchen`,
      `order:${txResult.order.orderNumber}`,
    ];
    if (txResult.order.tableSessionId) {
      rooms.push(`table_session:${txResult.order.tableSessionId}`);
    }
    emitRealtimeEvent({
      restaurantId,
      rooms,
      event: "order:created",
      data: { order: txResult.order },
    });
    if (txResult.order.tableSessionId) {
      emitRealtimeEvent({
        restaurantId,
        rooms: [`restaurant:${restaurantId}:admin`, `table_session:${txResult.order.tableSessionId}`],
        event: "table:session_updated",
        data: { tableSessionId: txResult.order.tableSessionId, orderNumber: txResult.order.orderNumber },
      });
    }
  }

  return txResult;
}

export async function getOrderTrackingDetail(
  restaurantId: string,
  orderNumber: string,
  authCtx: { userId: string | null; isStaff: boolean },
  verification?: { trackingToken?: string | null; phone?: string | null }
): Promise<OrderDetailDTO> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const cleanNum = orderNumber.trim().toUpperCase();
    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.orderNumber, cleanNum)))
      .limit(1);

    if (!orderRow) {
      throw new NotFoundError(`Order '${cleanNum}' not found`);
    }

    const isOwner = Boolean(authCtx.userId && orderRow.userId === authCtx.userId);
    let tokenMatches = false;
    if (verification?.trackingToken && orderRow.guestTrackingTokenHash) {
      const candidate = hashToken(verification.trackingToken);
      const bufA = Buffer.from(candidate);
      const bufB = Buffer.from(orderRow.guestTrackingTokenHash);
      tokenMatches = bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
    }
    const phoneMatches = verification?.phone
      ? phonesMatch(verification.phone, orderRow.customerPhoneSnapshot)
      : false;

    if (!authCtx.isStaff && !isOwner && !tokenMatches && !phoneMatches) {
      throw new ForbiddenError(
        "Verification required: provide your tracking link, sign in, or confirm your phone number."
      );
    }

    const [settingsRow] = await tx
      .select({ customerCancelGraceSeconds: restaurantSettings.customerCancelGraceSeconds })
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, restaurantId))
      .limit(1);

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [orderRow], true);
    return {
      ...hydrated!,
      customerCancelGraceSeconds: settingsRow?.customerCancelGraceSeconds ?? 120,
    };
  });
}

export async function listCustomerOrders(
  restaurantId: string,
  userId: string
): Promise<OrderDetailDTO[]> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.userId, userId)))
      .orderBy(desc(orders.createdAt))
      .limit(40);

    return hydrateOrderDetails(tx, restaurantId, rows, true);
  });
}

async function restoreOrderResourcesInTx(
  tx: TenantTransaction,
  restaurantId: string,
  orderId: string,
  orderNumber: string,
  actorUserId: string | null
) {
  const deducted = await tx
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.restaurantId, restaurantId),
        eq(inventoryMovements.referenceOrderId, orderId),
        eq(inventoryMovements.reason, "order_deduct")
      )
    );

  const alreadyRestored = await tx
    .select({ id: inventoryMovements.id })
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.restaurantId, restaurantId),
        eq(inventoryMovements.referenceOrderId, orderId),
        eq(inventoryMovements.reason, "order_restore")
      )
    )
    .limit(1);

  if (alreadyRestored.length === 0) {
    const restoreMap = new Map<string, number>();
    for (const mov of deducted) {
      restoreMap.set(mov.dishId, (restoreMap.get(mov.dishId) ?? 0) + Math.abs(mov.delta));
    }

    for (const dishId of Array.from(restoreMap.keys()).sort()) {
      const qty = restoreMap.get(dishId) ?? 0;
      if (qty <= 0) continue;

      const updatedInv = await tx.execute<{
        stock_quantity: number;
        auto_disable_on_zero: boolean;
      }>(sql`
        UPDATE public.dish_inventory
        SET stock_quantity = stock_quantity + ${qty},
            updated_at = pg_catalog.now()
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND dish_id = ${dishId}::pg_catalog.uuid
        RETURNING stock_quantity, auto_disable_on_zero
      `);

      if (updatedInv.rows[0]) {
        const nextBalance = updatedInv.rows[0].stock_quantity;
        if (nextBalance > 0 && updatedInv.rows[0].auto_disable_on_zero) {
          await tx
            .update(dishes)
            .set({ isAvailable: true, updatedAt: new Date() })
            .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.id, dishId)));
        }
        await tx.insert(inventoryMovements).values({
          restaurantId,
          dishId,
          delta: qty,
          balanceAfter: nextBalance,
          reason: "order_restore",
          referenceOrderId: orderId,
          note: `Restored from cancelled order ${orderNumber}`,
          createdBy: actorUserId,
        });
      }
    }
  }

  // Roll back coupon redemption if any
  const [redemption] = await tx
    .select()
    .from(couponRedemptions)
    .where(
      and(
        eq(couponRedemptions.restaurantId, restaurantId),
        eq(couponRedemptions.orderId, orderId)
      )
    )
    .limit(1);

  if (redemption) {
    await tx.execute(sql`
      UPDATE public.coupons
      SET used_count = GREATEST(used_count - 1, 0),
          updated_at = pg_catalog.now()
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id = ${redemption.couponId}::pg_catalog.uuid
    `);
    await tx
      .delete(couponRedemptions)
      .where(
        and(
          eq(couponRedemptions.restaurantId, restaurantId),
          eq(couponRedemptions.id, redemption.id)
        )
      );
  }
}

async function applyOrderStatusTransitionInTx(
  tx: TenantTransaction,
  restaurantId: string,
  orderRow: typeof orders.$inferSelect,
  nextStatus: OrderStatus,
  actor: { userId: string | null; role: string },
  note?: string
) {
  const currentStatus = orderRow.status as OrderStatus;
  const allowed = VALID_ORDER_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(nextStatus)) {
    throw new ConflictError(
      `Cannot change order from '${currentStatus}' to '${nextStatus}'`
    );
  }
  if (nextStatus === "out_for_delivery" && orderRow.orderType !== "delivery") {
    throw new ValidationError("Only delivery orders can transition to out_for_delivery");
  }

  const now = new Date();
  const patch: Partial<typeof orders.$inferInsert> = {
    status: nextStatus,
    updatedAt: now,
  };

  if (nextStatus === "confirmed") patch.acceptedAt = orderRow.acceptedAt ?? now;
  if (nextStatus === "preparing") {
    patch.acceptedAt = orderRow.acceptedAt ?? now;
    patch.preparingAt = orderRow.preparingAt ?? now;
  }
  if (nextStatus === "ready") patch.readyAt = orderRow.readyAt ?? now;
  if (nextStatus === "out_for_delivery") {
    patch.dispatchedAt = orderRow.dispatchedAt ?? now;
    patch.deliveryStatus = "in_transit";
  }
  if (nextStatus === "completed") {
    patch.completedAt = now;
    if (orderRow.orderType === "delivery") {
      patch.deliveredAt = orderRow.deliveredAt ?? now;
      patch.deliveryStatus = "delivered";
    }
  }
  if (nextStatus === "cancelled") {
    patch.cancelledAt = now;
    patch.cancellationReason = note ?? "Cancelled";
    await restoreOrderResourcesInTx(tx, restaurantId, orderRow.id, orderRow.orderNumber, actor.userId);
    if (orderRow.tableSessionId) {
      await tx.execute(sql`
        UPDATE public.table_sessions
        SET total_amount_minor = GREATEST(total_amount_minor - ${orderRow.totalMinor}, 0),
            updated_at = pg_catalog.now()
        WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
          AND id = ${orderRow.tableSessionId}::pg_catalog.uuid
      `);
    }
  }

  const [updated] = await tx
    .update(orders)
    .set(patch)
    .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderRow.id)))
    .returning();

  await tx.insert(orderStatusEvents).values({
    restaurantId,
    orderId: orderRow.id,
    fromStatus: currentStatus,
    toStatus: nextStatus,
    actorUserId: actor.userId,
    actorRole: actor.role,
    note: note ?? null,
  });

  const [outbox] = await tx
    .insert(outboxEvents)
    .values({
      restaurantId,
      aggregateType: "order",
      aggregateId: orderRow.id,
      eventType: `order.${nextStatus}`,
      payload: {
        orderId: orderRow.id,
        orderNumber: orderRow.orderNumber,
        fromStatus: currentStatus,
        toStatus: nextStatus,
      },
    })
    .returning({ id: outboxEvents.id });

  await tx.execute(
    sql`SELECT pg_catalog.pg_notify('outbox_events', ${String(outbox!.id)})`
  );

  await recordAuditLog(tx, {
    restaurantId,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "order.status_changed",
    resourceType: "order",
    resourceId: orderRow.id,
    metadata: {
      orderNumber: orderRow.orderNumber,
      fromStatus: currentStatus,
      toStatus: nextStatus,
      note: note ?? null,
    },
  });

  return updated!;
}

export async function cancelOrderByCustomer(
  restaurantId: string,
  orderNumber: string,
  reason: string | undefined,
  authCtx: { userId: string | null; role: Role },
  verification?: { trackingToken?: string | null; phone?: string | null }
): Promise<OrderDetailDTO> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const cleanNum = orderNumber.trim().toUpperCase();
    const locked = await tx.execute<{ id: string }>(sql`
      SELECT id FROM public.orders
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND order_number = ${cleanNum}
      FOR UPDATE
    `);

    if (!locked.rows[0]) {
      throw new NotFoundError(`Order '${cleanNum}' not found`);
    }

    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, locked.rows[0].id)))
      .limit(1);

    if (!orderRow) throw new NotFoundError("Order not found");

    const isOwner = Boolean(authCtx.userId && orderRow.userId === authCtx.userId);
    let tokenMatches = false;
    if (verification?.trackingToken && orderRow.guestTrackingTokenHash) {
      const candidate = hashToken(verification.trackingToken);
      const bufA = Buffer.from(candidate);
      const bufB = Buffer.from(orderRow.guestTrackingTokenHash);
      tokenMatches = bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
    }
    const phoneMatches = verification?.phone
      ? phonesMatch(verification.phone, orderRow.customerPhoneSnapshot)
      : false;

    if (!isOwner && !tokenMatches && !phoneMatches) {
      throw new ForbiddenError("You are not authorized to cancel this order");
    }

    if (orderRow.status !== "pending" && orderRow.status !== "confirmed") {
      throw new ConflictError(
        `Orders in '${orderRow.status}' status can no longer be cancelled by the customer`
      );
    }

    const [settingsRow] = await tx
      .select({ customerCancelGraceSeconds: restaurantSettings.customerCancelGraceSeconds })
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, restaurantId))
      .limit(1);

    const graceSeconds = settingsRow?.customerCancelGraceSeconds ?? 120;
    const elapsedSeconds = (Date.now() - orderRow.createdAt.getTime()) / 1000;
    if (orderRow.status === "confirmed" && elapsedSeconds > graceSeconds) {
      throw new ConflictError(
        `Customer cancellation grace window (${graceSeconds}s) has elapsed`
      );
    }

    const updated = await applyOrderStatusTransitionInTx(
      tx,
      restaurantId,
      orderRow,
      "cancelled",
      { userId: authCtx.userId, role: authCtx.role },
      reason?.trim() || "Cancelled by customer"
    );

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [updated], true);
    return hydrated!;
  });
}

export async function listAdminOrders(
  restaurantId: string,
  filters?: {
    status?: string | null;
    orderType?: string | null;
    search?: string | null;
    limit?: number;
  }
): Promise<OrderDetailDTO[]> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const conditions = [eq(orders.restaurantId, restaurantId)];
    if (filters?.status && filters.status !== "all") {
      conditions.push(eq(orders.status, filters.status as OrderStatus));
    }
    if (filters?.orderType && filters.orderType !== "all") {
      conditions.push(
        eq(orders.orderType, filters.orderType as "dine_in" | "takeaway" | "delivery")
      );
    }

    const rows = await tx
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt))
      .limit(filters?.limit ?? 100);

    const hydrated = await hydrateOrderDetails(tx, restaurantId, rows, true);
    const q = filters?.search?.trim().toLowerCase();
    if (!q) return hydrated;

    return hydrated.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
    );
  });
}

export async function transitionAdminOrderStatus(
  restaurantId: string,
  orderId: string,
  rawNextStatus: OrderStatus | string,
  actor: { userId: string; role: Role },
  note?: string
): Promise<OrderDetailDTO> {
  const nextStatus = normalizeOrderStatus(String(rawNextStatus));
  if (nextStatus === "confirmed") requirePermission(actor.role, "order:accept_confirm");
  else if (nextStatus === "preparing" || nextStatus === "ready") {
    requirePermission(actor.role, "order:kitchen_prep");
  } else if (nextStatus === "served" || nextStatus === "out_for_delivery" || nextStatus === "completed") {
    requirePermission(actor.role, "order:fulfill_handoff");
  } else if (nextStatus === "cancelled") {
    requirePermission(actor.role, "order:cancel");
  }

  const dto = await withTenantTransaction(restaurantId, async (tx) => {
    const locked = await tx.execute<{ id: string }>(sql`
      SELECT id FROM public.orders
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id = ${orderId}::pg_catalog.uuid
      FOR UPDATE
    `);
    if (!locked.rows[0]) {
      throw new NotFoundError("Order not found");
    }

    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)))
      .limit(1);

    if (!orderRow) throw new NotFoundError("Order not found");

    const updated = await applyOrderStatusTransitionInTx(
      tx,
      restaurantId,
      orderRow,
      nextStatus,
      actor,
      note
    );

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [updated], true);
    return hydrated!;
  });

  const rooms = [
    `restaurant:${restaurantId}:admin`,
    `restaurant:${restaurantId}:kitchen`,
    `order:${dto.orderNumber}`,
  ];
  if (dto.tableSessionId) rooms.push(`table_session:${dto.tableSessionId}`);
  emitRealtimeEvent({
    restaurantId,
    rooms,
    event: "order:status_changed",
    data: { order: dto },
  });

  return dto;
}

export const deliveryUpdateSchema = z.object({
  assignedStaffId: z.string().uuid().nullable().optional(),
  deliveryStatus: z
    .enum(["unassigned", "assigned", "picked_up", "on_the_way", "in_transit", "arriving_soon", "delivered"])
    .optional(),
  note: z.string().trim().max(300).optional(),
});

export async function updateAdminOrderDelivery(
  restaurantId: string,
  orderId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
): Promise<OrderDetailDTO> {
  requirePermission(actor.role, "order:fulfill_handoff");
  const input = deliveryUpdateSchema.parse(rawInput);

  const dto = await withTenantTransaction(restaurantId, async (tx) => {
    const locked = await tx.execute<{ id: string }>(sql`
      SELECT id FROM public.orders
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id = ${orderId}::pg_catalog.uuid
      FOR UPDATE
    `);
    if (!locked.rows[0]) throw new NotFoundError("Order not found");

    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)))
      .limit(1);

    if (!orderRow) throw new NotFoundError("Order not found");
    if (orderRow.orderType !== "delivery") {
      throw new ValidationError("Delivery assignment applies only to delivery orders");
    }

    let nextStaffId = orderRow.assignedStaffId;
    let nextStaffName = orderRow.assignedStaffNameSnapshot;
    let partnerUserId: string | null = null;
    let partnerPhone = "+919800000000";

    if (input.assignedStaffId !== undefined) {
      if (input.assignedStaffId === null) {
        nextStaffId = null;
        nextStaffName = null;
      } else {
        const [member] = await tx
          .select({
            id: restaurantMembers.id,
            userId: restaurantMembers.userId,
            isActive: restaurantMembers.isActive,
            name: user.name,
            phone: user.phone,
          })
          .from(restaurantMembers)
          .innerJoin(user, eq(restaurantMembers.userId, user.id))
          .where(
            and(
              eq(restaurantMembers.restaurantId, restaurantId),
              eq(restaurantMembers.id, input.assignedStaffId)
            )
          )
          .limit(1);

        if (!member || !member.isActive) {
          throw new ValidationError("Selected staff member is not active in this restaurant");
        }
        nextStaffId = member.id;
        nextStaffName = member.name;
        partnerUserId = member.userId;
        partnerPhone = member.phone || "+919800000000";
      }
    }

    const nextDeliveryStatus =
      input.deliveryStatus ??
      (nextStaffId && (orderRow.deliveryStatus === "unassigned" || !orderRow.deliveryStatus)
        ? "assigned"
        : orderRow.deliveryStatus ?? "unassigned");

    const now = new Date();
    await tx
      .update(orders)
      .set({
        assignedStaffId: nextStaffId,
        assignedStaffNameSnapshot: nextStaffName,
        deliveryStatus: nextDeliveryStatus,
        dispatchedAt:
          nextDeliveryStatus === "picked_up" ||
          nextDeliveryStatus === "in_transit" ||
          nextDeliveryStatus === "on_the_way"
            ? orderRow.dispatchedAt ?? now
            : orderRow.dispatchedAt,
        deliveredAt:
          nextDeliveryStatus === "delivered" ? now : orderRow.deliveredAt,
        updatedAt: now,
      })
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)));

    // Sync rich delivery_assignments record for partner workspace & customer call/location sharing
    if (nextStaffId && nextStaffName) {
      const normalizedAssignStatus =
        nextDeliveryStatus === "in_transit"
          ? "on_the_way"
          : nextDeliveryStatus === "unassigned"
            ? "assigned"
            : nextDeliveryStatus;

      const existingAssign = await tx
        .select({ id: deliveryAssignments.id })
        .from(deliveryAssignments)
        .where(
          and(
            eq(deliveryAssignments.restaurantId, restaurantId),
            eq(deliveryAssignments.orderId, orderId)
          )
        )
        .limit(1);

      if (existingAssign[0]) {
        await tx
          .update(deliveryAssignments)
          .set({
            partnerMemberId: nextStaffId,
            ...(partnerUserId ? { partnerUserId } : {}),
            partnerNameSnapshot: nextStaffName,
            ...(input.assignedStaffId ? { partnerPhoneSnapshot: partnerPhone } : {}),
            status: normalizedAssignStatus as
              | "assigned"
              | "picked_up"
              | "on_the_way"
              | "arriving_soon"
              | "delivered"
              | "cancelled",
            pickedUpAt: normalizedAssignStatus === "picked_up" ? now : undefined,
            onTheWayAt: normalizedAssignStatus === "on_the_way" ? now : undefined,
            arrivingSoonAt: normalizedAssignStatus === "arriving_soon" ? now : undefined,
            deliveredAt: normalizedAssignStatus === "delivered" ? now : undefined,
            updatedAt: now,
          })
          .where(
            and(
              eq(deliveryAssignments.restaurantId, restaurantId),
              eq(deliveryAssignments.id, existingAssign[0].id)
            )
          );
      } else {
        await tx.insert(deliveryAssignments).values({
          restaurantId,
          orderId,
          partnerMemberId: nextStaffId,
          partnerUserId,
          partnerNameSnapshot: nextStaffName,
          partnerPhoneSnapshot: partnerPhone,
          status: normalizedAssignStatus as
            | "assigned"
            | "picked_up"
            | "on_the_way"
            | "arriving_soon"
            | "delivered"
            | "cancelled",
          assignedByUserId: actor.userId,
          codExpectedMinor:
            orderRow.paymentMethod === "cash_on_delivery" && orderRow.paymentStatus !== "paid"
              ? orderRow.totalMinor
              : 0,
        });
      }
    }

    // Sync order lifecycle cleanly when courier picks up or completes delivery
    const [reloaded] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)))
      .limit(1);

    let finalOrder = reloaded!;
    if (
      (nextDeliveryStatus === "picked_up" ||
        nextDeliveryStatus === "in_transit" ||
        nextDeliveryStatus === "on_the_way") &&
      reloaded!.status === "ready"
    ) {
      finalOrder = await applyOrderStatusTransitionInTx(
        tx,
        restaurantId,
        reloaded!,
        "out_for_delivery",
        actor,
        input.note ?? `Dispatched with ${nextStaffName ?? "courier"}`
      );
    } else if (
      nextDeliveryStatus === "delivered" &&
      (reloaded!.status === "ready" || reloaded!.status === "out_for_delivery")
    ) {
      finalOrder = await applyOrderStatusTransitionInTx(
        tx,
        restaurantId,
        reloaded!,
        "completed",
        actor,
        input.note ?? `Delivered by ${nextStaffName ?? "courier"}`
      );
    } else {
      await recordAuditLog(tx, {
        restaurantId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: "order.delivery_updated",
        resourceType: "order",
        resourceId: orderId,
        metadata: {
          orderNumber: orderRow.orderNumber,
          assignedStaffId: nextStaffId,
          assignedStaffName: nextStaffName,
          deliveryStatus: nextDeliveryStatus,
        },
      });
    }

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [finalOrder], true);
    return hydrated!;
  });

  const rooms = [`restaurant:${restaurantId}:admin`, `order:${dto.orderNumber}`];
  if (dto.assignedStaffId) rooms.push(`delivery_partner:${dto.assignedStaffId}`);
  emitRealtimeEvent({
    restaurantId,
    rooms,
    event: "delivery:status_changed",
    data: { order: dto },
  });

  return dto;
}

export async function markOrderPaidManually(
  restaurantId: string,
  orderId: string,
  actor: { userId: string; role: Role }
): Promise<OrderDetailDTO> {
  requirePermission(actor.role, "payment:collect_manual");

  const dto = await withTenantTransaction(restaurantId, async (tx) => {
    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)))
      .limit(1);
    if (!orderRow) throw new NotFoundError("Order not found");
    if (orderRow.status === "cancelled") {
      throw new ConflictError("Cannot record payment on a cancelled order");
    }

    const now = new Date();
    await tx
      .update(payments)
      .set({
        status: "paid",
        recordedByUserId: actor.userId,
        updatedAt: now,
      })
      .where(and(eq(payments.restaurantId, restaurantId), eq(payments.orderId, orderId)));

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paymentStatus: "paid",
        updatedAt: now,
      })
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderId)))
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "payment.collected_manual",
      resourceType: "order",
      resourceId: orderId,
      metadata: { orderNumber: orderRow.orderNumber, amountMinor: orderRow.totalMinor },
    });

    const [hydrated] = await hydrateOrderDetails(tx, restaurantId, [updatedOrder!], true);
    return hydrated!;
  });

  emitRealtimeEvent({
    restaurantId,
    rooms: [`restaurant:${restaurantId}:admin`, `order:${dto.orderNumber}`],
    event: "table:payment_updated",
    data: { orderNumber: dto.orderNumber, paymentStatus: dto.paymentStatus },
  });

  return dto;
}
