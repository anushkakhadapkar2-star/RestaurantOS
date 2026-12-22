import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { customerProfiles } from "./customers";
import {
  itemPrepStatusEnum,
  orderStatusEnum,
  orderTypeEnum,
  paymentMethodEnum,
  paymentStatusEnum,
} from "./enums";
import {
  dishes,
  dishVariants,
  modifierGroups,
  modifierOptions,
} from "./menu";
import { diningTables, tableSessions } from "./tables";
import { restaurantMembers, restaurants } from "./tenancy";

export const orders = pgTable(
  "orders",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    orderNumber: varchar("order_number", { length: 32 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    customerProfileId: uuid("customer_profile_id"),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    guestTrackingTokenHash: varchar("guest_tracking_token_hash", { length: 128 }),
    orderType: orderTypeEnum("order_type").notNull(),
    diningTableId: uuid("dining_table_id"),
    tableSessionId: uuid("table_session_id"),
    tableNumberSnapshot: varchar("table_number_snapshot", { length: 32 }),
    status: orderStatusEnum("status").default("pending").notNull(),
    paymentStatus: paymentStatusEnum("payment_status").default("unpaid").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    subtotalMinor: integer("subtotal_minor").notNull(),
    discountMinor: integer("discount_minor").default(0).notNull(),
    taxMinor: integer("tax_minor").default(0).notNull(),
    serviceChargeMinor: integer("service_charge_minor").default(0).notNull(),
    deliveryFeeMinor: integer("delivery_fee_minor").default(0).notNull(),
    totalMinor: integer("total_minor").notNull(),
    couponCodeSnapshot: varchar("coupon_code_snapshot", { length: 40 }),
    customerNameSnapshot: varchar("customer_name_snapshot", { length: 120 }).notNull(),
    customerPhoneSnapshot: varchar("customer_phone_snapshot", { length: 32 }).notNull(),
    customerEmailSnapshot: varchar("customer_email_snapshot", { length: 255 }),
    deliveryAddressSnapshot: jsonb("delivery_address_snapshot"),
    specialInstructions: text("special_instructions"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    estimatedReadyAt: timestamp("estimated_ready_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    preparingAt: timestamp("preparing_at", { withTimezone: true }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: varchar("cancellation_reason", { length: 300 }),
    assignedStaffId: uuid("assigned_staff_id").references(() => restaurantMembers.id, {
      onDelete: "set null",
    }),
    assignedStaffNameSnapshot: varchar("assigned_staff_name_snapshot", { length: 120 }),
    deliveryStatus: varchar("delivery_status", { length: 40 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_orders_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_orders_number").on(t.restaurantId, t.orderNumber),
    unique("uq_orders_idempotency").on(t.restaurantId, t.idempotencyKey),
    foreignKey({
      name: "fk_orders_customer_profile",
      columns: [t.restaurantId, t.customerProfileId],
      foreignColumns: [customerProfiles.restaurantId, customerProfiles.id],
    }).onDelete("set null"),
    foreignKey({
      name: "fk_orders_table",
      columns: [t.restaurantId, t.diningTableId],
      foreignColumns: [diningTables.restaurantId, diningTables.id],
    }).onDelete("set null"),
    foreignKey({
      name: "fk_orders_table_session",
      columns: [t.restaurantId, t.tableSessionId],
      foreignColumns: [tableSessions.restaurantId, tableSessions.id],
    }).onDelete("set null"),
    check(
      "chk_orders_amounts",
      sql`${t.subtotalMinor} >= 0 AND ${t.discountMinor} >= 0 AND ${t.taxMinor} >= 0 AND ${t.serviceChargeMinor} >= 0 AND ${t.deliveryFeeMinor} >= 0 AND ${t.totalMinor} >= 0`
    ),
    index("idx_orders_status").on(t.restaurantId, t.status, t.createdAt),
    index("idx_orders_table_session").on(t.restaurantId, t.tableSessionId),
    index("idx_orders_user").on(t.restaurantId, t.userId, t.createdAt),
    index("idx_orders_guest_token").on(t.restaurantId, t.guestTrackingTokenHash),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    dishId: uuid("dish_id"),
    variantId: uuid("variant_id"),
    dishNameSnapshot: varchar("dish_name_snapshot", { length: 160 }).notNull(),
    variantNameSnapshot: varchar("variant_name_snapshot", { length: 100 }),
    unitBasePriceMinor: integer("unit_base_price_minor").notNull(),
    unitModifiersTotalMinor: integer("unit_modifiers_total_minor").default(0).notNull(),
    quantity: integer("quantity").notNull(),
    lineTotalMinor: integer("line_total_minor").notNull(),
    specialInstructions: varchar("special_instructions", { length: 300 }),
    prepStatus: itemPrepStatusEnum("prep_status").default("pending").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_order_items_restaurant_id").on(t.restaurantId, t.id),
    foreignKey({
      name: "fk_order_items_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_order_items_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("set null"),
    foreignKey({
      name: "fk_order_items_variant",
      columns: [t.restaurantId, t.dishId, t.variantId],
      foreignColumns: [
        dishVariants.restaurantId,
        dishVariants.dishId,
        dishVariants.id,
      ],
    }).onDelete("set null"),
    check(
      "chk_order_items_variant_requires_dish",
      sql`${t.variantId} IS NULL OR ${t.dishId} IS NOT NULL`
    ),
    check(
      "chk_order_items_qty_total",
      sql`${t.quantity} > 0 AND ${t.unitBasePriceMinor} >= 0 AND ${t.lineTotalMinor} >= 0`
    ),
    index("idx_order_items_order").on(t.restaurantId, t.orderId),
  ]
);

export const orderItemModifiers = pgTable(
  "order_item_modifiers",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id").notNull(),
    modifierGroupId: uuid("modifier_group_id"),
    modifierOptionId: uuid("modifier_option_id"),
    groupNameSnapshot: varchar("group_name_snapshot", { length: 120 }).notNull(),
    optionNameSnapshot: varchar("option_name_snapshot", { length: 120 }).notNull(),
    priceDeltaMinor: integer("price_delta_minor").default(0).notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_order_item_mods_item",
      columns: [t.restaurantId, t.orderItemId],
      foreignColumns: [orderItems.restaurantId, orderItems.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_order_item_mods_group",
      columns: [t.restaurantId, t.modifierGroupId],
      foreignColumns: [modifierGroups.restaurantId, modifierGroups.id],
    }).onDelete("set null"),
    foreignKey({
      name: "fk_order_item_mods_option",
      columns: [t.restaurantId, t.modifierGroupId, t.modifierOptionId],
      foreignColumns: [
        modifierOptions.restaurantId,
        modifierOptions.groupId,
        modifierOptions.id,
      ],
    }).onDelete("set null"),
    check(
      "chk_order_item_mods_option_requires_group",
      sql`${t.modifierOptionId} IS NULL OR ${t.modifierGroupId} IS NOT NULL`
    ),
    index("idx_order_item_mods_item").on(t.restaurantId, t.orderItemId),
  ]
);

export const orderStatusEvents = pgTable(
  "order_status_events",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    fromStatus: orderStatusEnum("from_status"),
    toStatus: orderStatusEnum("to_status").notNull(),
    actorUserId: uuid("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    actorRole: varchar("actor_role", { length: 32 }).notNull(),
    note: varchar("note", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_order_status_events_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    index("idx_order_status_events_order").on(
      t.restaurantId,
      t.orderId,
      t.createdAt
    ),
  ]
);
