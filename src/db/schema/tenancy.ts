import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { orderTypeEnum, staffRoleEnum } from "./enums";

export const restaurants = pgTable(
  "restaurants",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    slug: varchar("slug", { length: 80 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    legalName: varchar("legal_name", { length: 200 }),
    description: text("description"),
    phone: varchar("phone", { length: 32 }),
    email: varchar("email", { length: 255 }),
    addressLine1: varchar("address_line1", { length: 255 }),
    addressLine2: varchar("address_line2", { length: 255 }),
    city: varchar("city", { length: 100 }),
    state: varchar("state", { length: 100 }),
    postalCode: varchar("postal_code", { length: 32 }),
    countryCode: char("country_code", { length: 2 }).default("IN").notNull(),
    timezone: varchar("timezone", { length: 64 }).default("Asia/Kolkata").notNull(),
    currency: char("currency", { length: 3 }).default("INR").notNull(),
    logoKey: varchar("logo_key", { length: 512 }),
    bannerKey: varchar("banner_key", { length: 512 }),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_restaurants_slug").on(t.slug),
    index("idx_restaurants_active").on(t.isActive),
  ]
);

export const restaurantDomains = pgTable(
  "restaurant_domains",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    domain: varchar("domain", { length: 255 }).notNull(),
    isPrimary: boolean("is_primary").default(false).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_restaurant_domains_domain").on(t.domain),
    index("idx_restaurant_domains_primary").on(t.restaurantId, t.isPrimary),
  ]
);

export const restaurantSettings = pgTable(
  "restaurant_settings",
  {
    restaurantId: uuid("restaurant_id")
      .primaryKey()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    taxRateBps: integer("tax_rate_bps").default(0).notNull(),
    taxInclusive: boolean("tax_inclusive").default(false).notNull(),
    serviceChargeBps: integer("service_charge_bps").default(0).notNull(),
    deliveryFeeMinor: integer("delivery_fee_minor").default(0).notNull(),
    minDeliveryOrderMinor: integer("min_delivery_order_minor").default(0).notNull(),
    freeDeliveryThresholdMinor: integer("free_delivery_threshold_minor"),
    deliveryRadiusKm: numeric("delivery_radius_km", { precision: 6, scale: 2 }),
    estimatedPrepMinutes: integer("estimated_prep_minutes").default(20).notNull(),
    acceptingOrders: boolean("accepting_orders").default(true).notNull(),
    kitchenBusyMode: boolean("kitchen_busy_mode").default(false).notNull(),
    busyExtraMinutes: integer("busy_extra_minutes").default(15).notNull(),
    enabledOrderTypes: orderTypeEnum("enabled_order_types")
      .array()
      .default(sql`ARRAY['dine_in','takeaway','delivery']::public.order_type_enum[]`)
      .notNull(),
    autoAcceptOrders: boolean("auto_accept_orders").default(false).notNull(),
    allowGuestCheckout: boolean("allow_guest_checkout").default(true).notNull(),
    customerCancelGraceSeconds: integer("customer_cancel_grace_seconds")
      .default(120)
      .notNull(),
    nextOrderSeq: bigint("next_order_seq", { mode: "number" }).default(1000).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check("chk_settings_tax_bps", sql`${t.taxRateBps} >= 0 AND ${t.taxRateBps} <= 5000`),
    check(
      "chk_settings_service_bps",
      sql`${t.serviceChargeBps} >= 0 AND ${t.serviceChargeBps} <= 3000`
    ),
    check("chk_settings_delivery_fee", sql`${t.deliveryFeeMinor} >= 0`),
    check("chk_settings_min_delivery", sql`${t.minDeliveryOrderMinor} >= 0`),
    check("chk_settings_prep_minutes", sql`${t.estimatedPrepMinutes} > 0`),
    check("chk_settings_busy_minutes", sql`${t.busyExtraMinutes} >= 0`),
    check("chk_settings_cancel_grace", sql`${t.customerCancelGraceSeconds} >= 0`),
  ]
);

export const operatingHours = pgTable(
  "operating_hours",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    dayOfWeek: smallint("day_of_week").notNull(),
    openTime: time("open_time").notNull(),
    closeTime: time("close_time").notNull(),
    isClosed: boolean("is_closed").default(false).notNull(),
    sortOrder: smallint("sort_order").default(0).notNull(),
  },
  (t) => [
    check("chk_operating_hours_dow", sql`${t.dayOfWeek} BETWEEN 0 AND 6`),
    check(
      "chk_operating_hours_times",
      sql`${t.isClosed} = true OR ${t.openTime} <> ${t.closeTime}`
    ),
    index("idx_operating_hours_lookup").on(t.restaurantId, t.dayOfWeek, t.sortOrder),
  ]
);

export const operatingHourOverrides = pgTable(
  "operating_hour_overrides",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    overrideDate: date("override_date").notNull(),
    isClosed: boolean("is_closed").default(true).notNull(),
    openTime: time("open_time"),
    closeTime: time("close_time"),
    reason: varchar("reason", { length: 200 }),
  },
  (t) => [
    unique("uq_operating_hour_overrides_date").on(t.restaurantId, t.overrideDate),
  ]
);

export const restaurantMembers = pgTable(
  "restaurant_members",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: staffRoleEnum("role").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    invitedBy: uuid("invited_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_restaurant_members_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_restaurant_members_user").on(t.restaurantId, t.userId),
    index("idx_restaurant_members_role").on(t.restaurantId, t.role, t.isActive),
  ]
);

export const staffInvitations = pgTable(
  "staff_invitations",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    role: staffRoleEnum("role").notNull(),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_staff_invitations_token").on(t.tokenHash),
    index("idx_staff_invitations_email").on(t.restaurantId, t.email),
  ]
);
