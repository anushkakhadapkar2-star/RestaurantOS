import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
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
import {
  deviceTypeEnum,
  notificationChannelEnum,
  notificationStatusEnum,
  outboxStatusEnum,
} from "./enums";
import { orders } from "./orders";
import { restaurants } from "./tenancy";

export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    aggregateType: varchar("aggregate_type", { length: 64 }).notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    payload: jsonb("payload").notNull(),
    status: outboxStatusEnum("status").default("pending").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_outbox_pending")
      .on(t.status, t.nextAttemptAt, t.id)
      .where(sql`${t.status} IN ('pending', 'processing')`),
    index("idx_outbox_restaurant").on(t.restaurantId, t.createdAt),
  ]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    guestTrackingTokenHash: varchar("guest_tracking_token_hash", { length: 128 }),
    deviceType: deviceTypeEnum("device_type").notNull(),
    fcmToken: text("fcm_token").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_push_subscriptions_token").on(t.restaurantId, t.fcmToken),
    index("idx_push_subscriptions_user").on(
      t.restaurantId,
      t.userId,
      t.isActive
    ),
    index("idx_push_subscriptions_device").on(
      t.restaurantId,
      t.deviceType,
      t.isActive
    ),
  ]
);

export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id"),
    channel: notificationChannelEnum("channel").notNull(),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    recipientRef: varchar("recipient_ref", { length: 255 }),
    status: notificationStatusEnum("status").notNull(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_notif_logs_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("set null"),
    index("idx_notif_logs_order").on(t.restaurantId, t.orderId, t.createdAt),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id").references(() => restaurants.id, {
      onDelete: "set null",
    }),
    actorUserId: uuid("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    actorRole: varchar("actor_role", { length: 32 }).notNull(),
    action: varchar("action", { length: 100 }).notNull(),
    resourceType: varchar("resource_type", { length: 64 }).notNull(),
    resourceId: uuid("resource_id"),
    metadata: jsonb("metadata"),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: varchar("user_agent", { length: 512 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("idx_audit_logs_restaurant").on(t.restaurantId, t.createdAt),
    index("idx_audit_logs_resource").on(
      t.restaurantId,
      t.resourceType,
      t.resourceId
    ),
  ]
);
