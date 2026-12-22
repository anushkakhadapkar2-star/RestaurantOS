import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { tableOperationalStatusEnum, tableSessionStatusEnum } from "./enums";
import { restaurants } from "./tenancy";

export const diningTables = pgTable(
  "dining_tables",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    tableNumber: varchar("table_number", { length: 32 }).notNull(),
    label: varchar("label", { length: 80 }),
    zone: varchar("zone", { length: 80 }).default("Main").notNull(),
    capacity: smallint("capacity").default(4).notNull(),
    status: tableOperationalStatusEnum("status").default("available").notNull(),
    qrToken: varchar("qr_token", { length: 64 }).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_dining_tables_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_dining_tables_number").on(t.restaurantId, t.tableNumber),
    unique("uq_dining_tables_qr_token").on(t.restaurantId, t.qrToken),
    check("chk_dining_tables_capacity", sql`${t.capacity} > 0`),
    index("idx_dining_tables_active").on(t.restaurantId, t.isActive, t.zone),
  ]
);

export const tableSessions = pgTable(
  "table_sessions",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    diningTableId: uuid("dining_table_id").notNull(),
    tableNumberSnapshot: varchar("table_number_snapshot", { length: 32 }).notNull(),
    sessionCode: varchar("session_code", { length: 40 }).notNull(),
    sessionTokenHash: varchar("session_token_hash", { length: 128 }).notNull(),
    guestName: varchar("guest_name", { length: 120 }),
    guestPhone: varchar("guest_phone", { length: 32 }),
    guestUserId: uuid("guest_user_id").references(() => user.id, { onDelete: "set null" }),
    status: tableSessionStatusEnum("status").default("open").notNull(),
    totalAmountMinor: integer("total_amount_minor").default(0).notNull(),
    paidAmountMinor: integer("paid_amount_minor").default(0).notNull(),
    billRequestedAt: timestamp("bill_requested_at", { withTimezone: true }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    thankYouShownAt: timestamp("thank_you_shown_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_table_sessions_restaurant_id").on(t.restaurantId, t.id),
    unique("uq_table_sessions_code").on(t.restaurantId, t.sessionCode),
    foreignKey({
      name: "fk_table_sessions_table",
      columns: [t.restaurantId, t.diningTableId],
      foreignColumns: [diningTables.restaurantId, diningTables.id],
    }).onDelete("restrict"),
    check(
      "chk_table_sessions_amounts",
      sql`${t.totalAmountMinor} >= 0 AND ${t.paidAmountMinor} >= 0`
    ),
    index("idx_table_sessions_active").on(t.restaurantId, t.diningTableId, t.status),
  ]
);
