import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import {
  paymentMethodEnum,
  paymentStatusEnum,
  refundStatusEnum,
  webhookProcessingStatusEnum,
} from "./enums";
import { orders } from "./orders";
import { tableSessions } from "./tables";
import { restaurants } from "./tenancy";

export const restaurantPaymentConfigs = pgTable(
  "restaurant_payment_configs",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    isEnabled: boolean("is_enabled").default(false).notNull(),
    keyIdPublic: varchar("key_id_public", { length: 255 }),
    apiSecretCiphertext: text("api_secret_ciphertext"),
    webhookSecretCiphertext: text("webhook_secret_ciphertext").notNull(),
    keyVersion: integer("key_version").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_restaurant_payment_configs_provider").on(
      t.restaurantId,
      t.provider
    ),
    check("chk_payment_configs_key_version", sql`${t.keyVersion} > 0`),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id"),
    tableSessionId: uuid("table_session_id"),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerTransactionId: varchar("provider_transaction_id", { length: 255 }),
    idempotencyKey: varchar("idempotency_key", { length: 128 }),
    method: paymentMethodEnum("method").notNull(),
    paymentChannel: varchar("payment_channel", { length: 32 }),
    receiptNumber: varchar("receipt_number", { length: 40 }),
    amountMinor: integer("amount_minor").notNull(),
    refundedAmountMinor: integer("refunded_amount_minor").default(0).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    status: paymentStatusEnum("status").notNull(),
    recordedByUserId: uuid("recorded_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    rawMetadata: jsonb("raw_metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_payments_restaurant_id").on(t.restaurantId, t.id),
    uniqueIndex("uq_payments_idempotency")
      .on(t.restaurantId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    uniqueIndex("uq_payments_provider_tx")
      .on(t.provider, t.providerTransactionId)
      .where(sql`${t.providerTransactionId} IS NOT NULL`),
    foreignKey({
      name: "fk_payments_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_payments_table_session",
      columns: [t.restaurantId, t.tableSessionId],
      foreignColumns: [tableSessions.restaurantId, tableSessions.id],
    }).onDelete("cascade"),
    check("chk_payments_target", sql`${t.orderId} IS NOT NULL OR ${t.tableSessionId} IS NOT NULL`),
    check("chk_payments_amount", sql`${t.amountMinor} >= 0`),
    check(
      "chk_payments_refund_ceiling",
      sql`${t.refundedAmountMinor} >= 0 AND ${t.refundedAmountMinor} <= ${t.amountMinor}`
    ),
    index("idx_payments_order").on(t.restaurantId, t.orderId),
    index("idx_payments_session").on(t.restaurantId, t.tableSessionId),
  ]
);

export const paymentRefunds = pgTable(
  "payment_refunds",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id").notNull(),
    orderId: uuid("order_id").notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerRefundId: varchar("provider_refund_id", { length: 255 }),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
    amountMinor: integer("amount_minor").notNull(),
    reason: varchar("reason", { length: 300 }).notNull(),
    status: refundStatusEnum("status").default("pending").notNull(),
    initiatedByUserId: uuid("initiated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    rawMetadata: jsonb("raw_metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_payment_refunds_idempotency").on(t.restaurantId, t.idempotencyKey),
    uniqueIndex("uq_payment_refunds_provider_ref")
      .on(t.provider, t.providerRefundId)
      .where(sql`${t.providerRefundId} IS NOT NULL`),
    foreignKey({
      name: "fk_payment_refunds_payment",
      columns: [t.restaurantId, t.paymentId],
      foreignColumns: [payments.restaurantId, payments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "fk_payment_refunds_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("cascade"),
    check("chk_payment_refunds_amount", sql`${t.amountMinor} > 0`),
    index("idx_payment_refunds_payment").on(t.restaurantId, t.paymentId, t.status),
  ]
);

export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerEventId: varchar("provider_event_id", { length: 255 }).notNull(),
    eventType: varchar("event_type", { length: 120 }).notNull(),
    paymentId: uuid("payment_id"),
    orderId: uuid("order_id"),
    signatureVerified: boolean("signature_verified").default(false).notNull(),
    processingStatus: webhookProcessingStatusEnum("processing_status")
      .default("received")
      .notNull(),
    attempts: integer("attempts").default(1).notNull(),
    payloadHash: char("payload_hash", { length: 64 }).notNull(),
    payload: jsonb("payload").notNull(),
    errorMessage: text("error_message"),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    unique("uq_webhook_provider_event").on(t.provider, t.providerEventId),
    foreignKey({
      name: "fk_webhook_payment",
      columns: [t.restaurantId, t.paymentId],
      foreignColumns: [payments.restaurantId, payments.id],
    }).onDelete("set null"),
    foreignKey({
      name: "fk_webhook_order",
      columns: [t.restaurantId, t.orderId],
      foreignColumns: [orders.restaurantId, orders.id],
    }).onDelete("set null"),
    index("idx_webhook_events_status").on(t.provider, t.processingStatus, t.receivedAt),
    index("idx_webhook_events_order").on(t.restaurantId, t.orderId),
  ]
);
