import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { restaurants } from "./tenancy";

export const customerProfiles = pgTable(
  "customer_profiles",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    name: varchar("name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 32 }),
    internalNotes: text("internal_notes"),
    isBlocked: boolean("is_blocked").default(false).notNull(),
    totalOrders: integer("total_orders").default(0).notNull(),
    totalSpentMinor: bigint("total_spent_minor", { mode: "number" })
      .default(0)
      .notNull(),
    lastOrderAt: timestamp("last_order_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_customer_profiles_restaurant_id").on(t.restaurantId, t.id),
    uniqueIndex("uq_customer_profiles_user")
      .on(t.restaurantId, t.userId)
      .where(sql`${t.userId} IS NOT NULL`),
    index("idx_customer_profiles_email").on(t.restaurantId, t.email),
    index("idx_customer_profiles_phone").on(t.restaurantId, t.phone),
  ]
);

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    customerProfileId: uuid("customer_profile_id").notNull(),
    label: varchar("label", { length: 60 }).default("Home").notNull(),
    line1: varchar("line1", { length: 255 }).notNull(),
    line2: varchar("line2", { length: 255 }),
    city: varchar("city", { length: 100 }).notNull(),
    state: varchar("state", { length: 100 }),
    postalCode: varchar("postal_code", { length: 32 }).notNull(),
    deliveryNotes: varchar("delivery_notes", { length: 300 }),
    lat: numeric("lat", { precision: 9, scale: 6 }),
    lng: numeric("lng", { precision: 9, scale: 6 }),
    isDefault: boolean("is_default").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_customer_addresses_profile",
      columns: [t.restaurantId, t.customerProfileId],
      foreignColumns: [customerProfiles.restaurantId, customerProfiles.id],
    }).onDelete("cascade"),
    index("idx_customer_addresses_profile").on(t.restaurantId, t.customerProfileId),
  ]
);
