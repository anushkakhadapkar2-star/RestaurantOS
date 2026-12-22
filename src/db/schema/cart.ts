import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { orderTypeEnum } from "./enums";
import {
  dishes,
  dishModifierGroups,
  dishVariants,
  modifierOptions,
} from "./menu";
import { diningTables } from "./tables";
import { restaurants } from "./tenancy";

export const carts = pgTable(
  "carts",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestTokenHash: varchar("guest_token_hash", { length: 128 }),
    orderType: orderTypeEnum("order_type").default("dine_in").notNull(),
    diningTableId: uuid("dining_table_id"),
    appliedCouponCode: varchar("applied_coupon_code", { length: 40 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_carts_restaurant_id").on(t.restaurantId, t.id),
    foreignKey({
      name: "fk_carts_table",
      columns: [t.restaurantId, t.diningTableId],
      foreignColumns: [diningTables.restaurantId, diningTables.id],
    }).onDelete("set null"),
    check(
      "chk_carts_owner_present",
      sql`${t.userId} IS NOT NULL OR ${t.guestTokenHash} IS NOT NULL`
    ),
    uniqueIndex("uq_carts_user")
      .on(t.restaurantId, t.userId)
      .where(sql`${t.userId} IS NOT NULL`),
    uniqueIndex("uq_carts_guest")
      .on(t.restaurantId, t.guestTokenHash)
      .where(sql`${t.guestTokenHash} IS NOT NULL`),
    index("idx_carts_expires").on(t.expiresAt),
  ]
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    cartId: uuid("cart_id").notNull(),
    dishId: uuid("dish_id").notNull(),
    variantId: uuid("variant_id"),
    quantity: integer("quantity").notNull(),
    specialInstructions: varchar("special_instructions", { length: 300 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_cart_items_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_cart_items_restaurant_id_dish").on(t.restaurantId, t.id, t.dishId),
    foreignKey({
      name: "fk_cart_items_cart",
      columns: [t.restaurantId, t.cartId],
      foreignColumns: [carts.restaurantId, carts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_cart_items_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_cart_items_variant",
      columns: [t.restaurantId, t.dishId, t.variantId],
      foreignColumns: [
        dishVariants.restaurantId,
        dishVariants.dishId,
        dishVariants.id,
      ],
    }).onDelete("set null"),
    check(
      "chk_cart_items_variant_requires_dish",
      sql`${t.variantId} IS NULL OR ${t.dishId} IS NOT NULL`
    ),
    check("chk_cart_items_qty", sql`${t.quantity} BETWEEN 1 AND 99`),
    index("idx_cart_items_cart").on(t.restaurantId, t.cartId),
  ]
);

export const cartItemModifiers = pgTable(
  "cart_item_modifiers",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    cartItemId: uuid("cart_item_id").notNull(),
    dishId: uuid("dish_id").notNull(),
    modifierGroupId: uuid("modifier_group_id").notNull(),
    modifierOptionId: uuid("modifier_option_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_cart_item_mods_item_opt").on(t.cartItemId, t.modifierOptionId),
    foreignKey({
      name: "fk_cart_item_mods_item",
      columns: [t.restaurantId, t.cartItemId, t.dishId],
      foreignColumns: [
        cartItems.restaurantId,
        cartItems.id,
        cartItems.dishId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_cart_item_mods_dish_group",
      columns: [t.restaurantId, t.dishId, t.modifierGroupId],
      foreignColumns: [
        dishModifierGroups.restaurantId,
        dishModifierGroups.dishId,
        dishModifierGroups.modifierGroupId,
      ],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_cart_item_mods_option",
      columns: [t.restaurantId, t.modifierGroupId, t.modifierOptionId],
      foreignColumns: [
        modifierOptions.restaurantId,
        modifierOptions.groupId,
        modifierOptions.id,
      ],
    }).onDelete("cascade"),
    index("idx_cart_item_mods_item").on(t.restaurantId, t.cartItemId),
  ]
);
