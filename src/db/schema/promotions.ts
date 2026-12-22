import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { discountTypeEnum } from "./enums";
import { orders } from "./orders";
import { restaurants } from "./tenancy";

export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 40 }).notNull(),
    description: varchar("description", { length: 255 }),
    discountType: discountTypeEnum("discount_type").notNull(),
    discountValue: integer("discount_value").notNull(),
    minOrderMinor: integer("min_order_minor").default(0).notNull(),
    maxDiscountMinor: integer("max_discount_minor"),
    maxTotalUses: integer("max_total_uses"),
    usedCount: integer("used_count").default(0).notNull(),
    maxUsesPerCustomer: integer("max_uses_per_customer").default(1).notNull(),
    validFrom: timestamp("valid_from", { withTimezone: true }).notNull(),
    validUntil: timestamp("valid_until", { withTimezone: true }).notNull(),
    applicableDishIds: uuid("applicable_dish_ids").array(),
    applicableCategoryIds: uuid("applicable_category_ids").array(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_coupons_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_coupons_code").on(t.restaurantId, t.code),
    check("chk_coupons_discount_val", sql`${t.discountValue} > 0`),
    check("chk_coupons_min_order", sql`${t.minOrderMinor} >= 0`),
    check(
      "chk_coupons_max_discount",
      sql`${t.maxDiscountMinor} IS NULL OR ${t.maxDiscountMinor} > 0`
    ),
    check("chk_coupons_dates", sql`${t.validUntil} > ${t.validFrom}`),
    check(
      "chk_coupons_usage_bounds",
      sql`${t.usedCount} >= 0 AND (${t.maxTotalUses} IS NULL OR ${t.usedCount} <= ${t.maxTotalUses})`
    ),
    index("idx_coupons_active").on(
      t.restaurantId,
      t.isActive,
      t.validFrom,
      t.validUntil
    ),
  ]
);

export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    couponId: uuid("coupon_id").notNull(),
    orderId: uuid("order_id").notNull(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    customerEmail: varchar("customer_email", { length: 255 }),
    discountAppliedMinor: integer("discount_applied_minor").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_coupon_redemptions_order").on(t.orderId),
    foreignKey({
      name: "fk_coupon_redemptions_coupon",
      columns: [t.restaurantId, t.couponId],
      foreignColumns: [coupons.restaurantId, coupons.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_coupon_redemptions_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    check("chk_coupon_redemptions_discount", sql`${t.discountAppliedMinor} >= 0`),
    index("idx_coupon_redemptions_user").on(
      t.restaurantId,
      t.couponId,
      t.userId
    ),
    index("idx_coupon_redemptions_email").on(
      t.restaurantId,
      t.couponId,
      t.customerEmail
    ),
  ]
);
