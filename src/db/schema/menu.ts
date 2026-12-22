import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { inventoryReasonEnum } from "./enums";
import { orders } from "./orders";
import { restaurants } from "./tenancy";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

export const categories = pgTable(
  "categories",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull(),
    description: text("description"),
    imageKey: varchar("image_key", { length: 512 }),
    sortOrder: integer("sort_order").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_categories_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_categories_slug").on(t.restaurantId, t.slug),
    index("idx_categories_active").on(t.restaurantId, t.isActive, t.sortOrder),
  ]
);

export const dishes = pgTable(
  "dishes",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 160 }).notNull(),
    description: text("description"),
    priceMinor: integer("price_minor").notNull(),
    discountedPriceMinor: integer("discounted_price_minor"),
    costPriceMinor: integer("cost_price_minor"),
    imageKey: varchar("image_key", { length: 512 }),
    prepMinutes: integer("prep_minutes").default(15).notNull(),
    calories: integer("calories"),
    spiceLevel: smallint("spice_level").default(0).notNull(),
    dietaryTags: text("dietary_tags")
      .array()
      .default(sql`ARRAY[]::text[]`)
      .notNull(),
    allergens: text("allergens")
      .array()
      .default(sql`ARRAY[]::text[]`)
      .notNull(),
    isFeatured: boolean("is_featured").default(false).notNull(),
    isAvailable: boolean("is_available").default(true).notNull(),
    trackInventory: boolean("track_inventory").default(false).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      () =>
        sql`pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(name, '')), 'A') || pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(description, '')), 'B')`
    ),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_dishes_restaurant_id").on(t.restaurantId, t.id),
    uniqueIndex("uq_dishes_slug_active")
      .on(t.restaurantId, t.slug)
      .where(sql`${t.deletedAt} IS NULL`),
    foreignKey({
      name: "fk_dishes_category",
      columns: [t.restaurantId, t.categoryId],
      foreignColumns: [categories.restaurantId, categories.id],
    }).onDelete("restrict"),
    check("chk_dishes_price", sql`${t.priceMinor} >= 0`),
    check(
      "chk_dishes_discounted_price",
      sql`${t.discountedPriceMinor} IS NULL OR (${t.discountedPriceMinor} >= 0 AND ${t.discountedPriceMinor} <= ${t.priceMinor})`
    ),
    check(
      "chk_dishes_cost_price",
      sql`${t.costPriceMinor} IS NULL OR ${t.costPriceMinor} >= 0`
    ),
    check("chk_dishes_prep", sql`${t.prepMinutes} > 0`),
    check("chk_dishes_spice", sql`${t.spiceLevel} BETWEEN 0 AND 5`),
    index("idx_dishes_category").on(
      t.restaurantId,
      t.categoryId,
      t.isAvailable,
      t.sortOrder
    ),
    index("idx_dishes_search_vector").using("gin", t.searchVector),
    index("idx_dishes_name_trgm").using("gin", sql`${t.name} gin_trgm_ops`),
    index("idx_dishes_dietary").using("gin", t.dietaryTags),
  ]
);

export const dishVariants = pgTable(
  "dish_variants",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    dishId: uuid("dish_id").notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    priceDeltaMinor: integer("price_delta_minor").default(0).notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    isAvailable: boolean("is_available").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (t) => [
    unique("uq_dish_variants_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_dish_variants_restaurant_dish_id").on(t.restaurantId, t.dishId, t.id),
    foreignKey({
      name: "fk_dish_variants_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("cascade"),
    index("idx_dish_variants_dish").on(t.restaurantId, t.dishId, t.sortOrder),
  ]
);

export const modifierGroups = pgTable(
  "modifier_groups",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    minSelect: smallint("min_select").default(0).notNull(),
    maxSelect: smallint("max_select").default(1).notNull(),
    isRequired: boolean("is_required").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_modifier_groups_restaurant_id").on(t.restaurantId, t.id),
    check(
      "chk_modifier_groups_bounds",
      sql`${t.minSelect} >= 0 AND ${t.maxSelect} >= ${t.minSelect}`
    ),
    index("idx_modifier_groups_restaurant").on(t.restaurantId),
  ]
);

export const modifierOptions = pgTable(
  "modifier_options",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    priceDeltaMinor: integer("price_delta_minor").default(0).notNull(),
    isAvailable: boolean("is_available").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (t) => [
    unique("uq_modifier_options_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_modifier_options_restaurant_group_id").on(
      t.restaurantId,
      t.groupId,
      t.id
    ),
    foreignKey({
      name: "fk_modifier_options_group",
      columns: [t.restaurantId, t.groupId],
      foreignColumns: [modifierGroups.restaurantId, modifierGroups.id],
    }).onDelete("cascade"),
    index("idx_modifier_options_group").on(t.restaurantId, t.groupId, t.sortOrder),
  ]
);

export const dishModifierGroups = pgTable(
  "dish_modifier_groups",
  {
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    dishId: uuid("dish_id").notNull(),
    modifierGroupId: uuid("modifier_group_id").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (t) => [
    primaryKey({
      name: "pk_dish_modifier_groups",
      columns: [t.restaurantId, t.dishId, t.modifierGroupId],
    }),
    foreignKey({
      name: "fk_dish_mod_groups_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_dish_mod_groups_group",
      columns: [t.restaurantId, t.modifierGroupId],
      foreignColumns: [modifierGroups.restaurantId, modifierGroups.id],
    }).onDelete("cascade"),
    index("idx_dish_mod_groups_dish").on(t.restaurantId, t.dishId),
  ]
);

export const dishInventory = pgTable(
  "dish_inventory",
  {
    dishId: uuid("dish_id").primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    stockQuantity: integer("stock_quantity").default(0).notNull(),
    lowStockThreshold: integer("low_stock_threshold").default(5).notNull(),
    autoDisableOnZero: boolean("auto_disable_on_zero").default(true).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_dish_inventory_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("cascade"),
    check("chk_dish_inventory_qty", sql`${t.stockQuantity} >= 0`),
    check("chk_dish_inventory_threshold", sql`${t.lowStockThreshold} >= 0`),
    index("idx_dish_inventory_stock").on(t.restaurantId, t.stockQuantity),
  ]
);

export const inventoryMovements = pgTable(
  "inventory_movements",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    dishId: uuid("dish_id").notNull(),
    delta: integer("delta").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: inventoryReasonEnum("reason").notNull(),
    referenceOrderId: uuid("reference_order_id"),
    note: varchar("note", { length: 255 }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_inv_movements_dish",
      columns: [t.restaurantId, t.dishId],
      foreignColumns: [dishes.restaurantId, dishes.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_inv_movements_order",
      columns: [t.restaurantId, t.referenceOrderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("set null"),
    check("chk_inv_movements_balance", sql`${t.balanceAfter} >= 0`),
    index("idx_inv_movements_dish").on(t.restaurantId, t.dishId, t.createdAt),
  ]
);
