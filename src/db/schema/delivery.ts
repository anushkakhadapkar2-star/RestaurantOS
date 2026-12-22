import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { deliveryAssignmentStatusEnum } from "./enums";
import { orders } from "./orders";
import { restaurantMembers, restaurants } from "./tenancy";

export const deliveryAssignments = pgTable(
  "delivery_assignments",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id").notNull(),
    partnerMemberId: uuid("partner_member_id").notNull(),
    partnerUserId: uuid("partner_user_id").references(() => user.id, { onDelete: "set null" }),
    partnerNameSnapshot: varchar("partner_name_snapshot", { length: 120 }).notNull(),
    partnerPhoneSnapshot: varchar("partner_phone_snapshot", { length: 32 }).notNull(),
    status: deliveryAssignmentStatusEnum("status").default("assigned").notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => user.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).defaultNow().notNull(),
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    onTheWayAt: timestamp("on_the_way_at", { withTimezone: true }),
    arrivingSoonAt: timestamp("arriving_soon_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    codExpectedMinor: integer("cod_expected_minor").default(0).notNull(),
    codCollectedMinor: integer("cod_collected_minor").default(0).notNull(),
    codCollectedAt: timestamp("cod_collected_at", { withTimezone: true }),
    notes: varchar("notes", { length: 300 }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_delivery_assignments_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_delivery_assignments_order").on(t.restaurantId, t.orderId),
    foreignKey({
      name: "fk_delivery_assignments_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_delivery_assignments_partner",
      columns: [t.restaurantId, t.partnerMemberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("restrict"),
    check(
      "chk_delivery_assignments_cod",
      sql`${t.codExpectedMinor} >= 0 AND ${t.codCollectedMinor} >= 0`
    ),
    index("idx_delivery_assignments_partner").on(t.restaurantId, t.partnerMemberId, t.status),
  ]
);

export const deliveryLocations = pgTable(
  "delivery_locations",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    assignmentId: uuid("assignment_id").notNull(),
    orderId: uuid("order_id").notNull(),
    partnerMemberId: uuid("partner_member_id").notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
    longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
    accuracyMeters: integer("accuracy_meters"),
    headingDeg: smallint("heading_deg"),
    speedKmh: numeric("speed_kmh", { precision: 5, scale: 1 }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_delivery_locations_assignment",
      columns: [t.restaurantId, t.assignmentId],
      foreignColumns: [deliveryAssignments.restaurantId, deliveryAssignments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_delivery_locations_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_delivery_locations_partner",
      columns: [t.restaurantId, t.partnerMemberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("cascade"),
    index("idx_delivery_locations_order").on(t.restaurantId, t.orderId, t.recordedAt),
  ]
);
