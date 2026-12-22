import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { withTenantTransaction } from "@/db";
import {
  orders,
  orderStatusEvents,
  outboxEvents,
  paymentRefunds,
  payments,
  paymentWebhookEvents,
  restaurantPaymentConfigs,
} from "@/db/schema";
import { resolveActiveTenantById } from "@/modules/tenancy/tenant-context";
import {
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/server/errors";
import { completeRefundInTransaction } from "../refunds";
import { decryptPaymentSecret } from "../secrets";
import { verifyRazorpayWebhookSignature } from "./razorpay";
import { verifyStripeWebhookSignature } from "./stripe";

export type SupportedWebhookProvider = "stripe" | "razorpay";

export interface ProcessWebhookInput {
  provider: SupportedWebhookProvider;
  restaurantId: string;
  rawBytes: Buffer;
  headers: Record<string, string | undefined>;
  masterEncryptionKey: string;
  nowEpochSec?: number;
}

export interface ProcessWebhookResult {
  status: "processed" | "duplicate" | "ignored";
  eventId: string;
}

function getHeader(
  headers: Record<string, string | undefined>,
  name: string
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

export async function processPaymentWebhook(
  input: ProcessWebhookInput
): Promise<ProcessWebhookResult> {
  const tenant = await resolveActiveTenantById(input.restaurantId);
  if (!tenant) {
    throw new NotFoundError("Active restaurant tenant not found for webhook");
  }

  // Retrieve encrypted tenant signing secret via RLS-scoped transaction
  const config = await withTenantTransaction(tenant.restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(restaurantPaymentConfigs)
      .where(
        and(
          eq(restaurantPaymentConfigs.restaurantId, tenant.restaurantId),
          eq(restaurantPaymentConfigs.provider, input.provider),
          eq(restaurantPaymentConfigs.isEnabled, true)
        )
      )
      .limit(1);
    return rows[0] ?? null;
  });

  if (!config) {
    throw new NotFoundError(
      `Enabled payment webhook config missing for provider '${input.provider}'`
    );
  }

  const webhookSecret = decryptPaymentSecret(
    config.webhookSecretCiphertext,
    tenant.restaurantId,
    input.provider,
    input.masterEncryptionKey
  );

  // Provider-specific verification on exact untouched wire bytes
  if (input.provider === "stripe") {
    const sig = getHeader(input.headers, "stripe-signature");
    const check = verifyStripeWebhookSignature(
      input.rawBytes,
      sig,
      webhookSecret,
      input.nowEpochSec
    );
    if (!check.valid) {
      throw new UnauthorizedError(check.reason ?? "Invalid Stripe webhook signature");
    }
  } else {
    const sig = getHeader(input.headers, "x-razorpay-signature");
    const check = verifyRazorpayWebhookSignature(input.rawBytes, sig, webhookSecret);
    if (!check.valid) {
      throw new UnauthorizedError(check.reason ?? "Invalid Razorpay webhook signature");
    }
  }

  // Only parse JSON AFTER signature verification succeeds
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(input.rawBytes.toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new ValidationError("Webhook body is not valid JSON");
  }

  const providerEventId =
    input.provider === "stripe"
      ? typeof payload.id === "string"
        ? payload.id
        : ""
      : getHeader(input.headers, "x-razorpay-event-id")?.trim() ?? "";

  if (!providerEventId) {
    throw new ValidationError("Missing provider webhook event ID");
  }

  const eventType =
    input.provider === "stripe"
      ? String(payload.type ?? "unknown")
      : String(payload.event ?? "unknown");

  const payloadHash = crypto
    .createHash("sha256")
    .update(input.rawBytes)
    .digest("hex");

  return withTenantTransaction(tenant.restaurantId, async (tx) => {
    const inserted = await tx
      .insert(paymentWebhookEvents)
      .values({
        restaurantId: tenant.restaurantId,
        provider: input.provider,
        providerEventId,
        eventType,
        signatureVerified: true,
        processingStatus: "received",
        payloadHash,
        payload,
      })
      .onConflictDoNothing({
        target: [paymentWebhookEvents.provider, paymentWebhookEvents.providerEventId],
      })
      .returning({ id: paymentWebhookEvents.id });

    if (inserted.length === 0) {
      const existing = await tx.execute<{
        id: string;
        processing_status: string;
      }>(sql`
        SELECT id, processing_status
        FROM public.payment_webhook_events
        WHERE provider = ${input.provider}
          AND provider_event_id = ${providerEventId}
        FOR UPDATE
      `);
      const row = existing.rows[0];
      if (!row) {
        // Cross-tenant event ID collision hidden by RLS -> reject safely
        throw new UnauthorizedError("Webhook event belongs to another tenant");
      }
      if (row.processing_status === "processed" || row.processing_status === "ignored") {
        return { status: "duplicate", eventId: providerEventId };
      }
      await tx.execute(sql`
        UPDATE public.payment_webhook_events
        SET attempts = attempts + 1
        WHERE id = ${row.id}::pg_catalog.uuid
      `);
    }

    const extracted = extractWebhookPaymentRefs(input.provider, payload);
    if (
      extracted.metadataRestaurantId &&
      extracted.metadataRestaurantId !== tenant.restaurantId
    ) {
      await markWebhookEventStatus(tx, tenant.restaurantId, input.provider, providerEventId, "ignored", null, null, "Metadata restaurant_id mismatch");
      return { status: "ignored", eventId: providerEventId };
    }

    if (!extracted.providerTransactionId) {
      await markWebhookEventStatus(tx, tenant.restaurantId, input.provider, providerEventId, "ignored", null, null, "No transaction reference");
      return { status: "ignored", eventId: providerEventId };
    }

    const lockedPayments = await tx.execute<{
      id: string;
      order_id: string;
      status: string;
    }>(sql`
      SELECT id, order_id, status
      FROM public.payments
      WHERE restaurant_id = ${tenant.restaurantId}::pg_catalog.uuid
        AND provider = ${input.provider}
        AND provider_transaction_id = ${extracted.providerTransactionId}
      FOR UPDATE
    `);

    const payment = lockedPayments.rows[0];
    if (!payment) {
      await markWebhookEventStatus(tx, tenant.restaurantId, input.provider, providerEventId, "ignored", null, null, "Payment not found in tenant");
      return { status: "ignored", eventId: providerEventId };
    }

    if (extracted.kind === "payment_succeeded") {
      if (payment.status === "pending" || payment.status === "unpaid") {
        await tx
          .update(payments)
          .set({ status: "paid", updatedAt: new Date() })
          .where(and(eq(payments.restaurantId, tenant.restaurantId), eq(payments.id, payment.id)));

        const [orderRow] = await tx
          .select({ id: orders.id, status: orders.status })
          .from(orders)
          .where(and(eq(orders.restaurantId, tenant.restaurantId), eq(orders.id, payment.order_id)))
          .limit(1);

        if (orderRow) {
          const nextOrderStatus = orderRow.status === "pending" ? "confirmed" : orderRow.status;
          await tx
            .update(orders)
            .set({
              paymentStatus: "paid",
              status: nextOrderStatus,
              acceptedAt: orderRow.status === "pending" ? new Date() : undefined,
              updatedAt: new Date(),
            })
            .where(and(eq(orders.restaurantId, tenant.restaurantId), eq(orders.id, orderRow.id)));

          if (orderRow.status === "pending") {
            await tx.insert(orderStatusEvents).values({
              restaurantId: tenant.restaurantId,
              orderId: orderRow.id,
              fromStatus: "pending",
              toStatus: "confirmed",
              actorUserId: null,
              actorRole: "system",
              note: `Confirmed via ${input.provider} webhook (${providerEventId})`,
            });
            const [evt] = await tx
              .insert(outboxEvents)
              .values({
                restaurantId: tenant.restaurantId,
                aggregateType: "order",
                aggregateId: orderRow.id,
                eventType: "order.status_changed",
                payload: { orderId: orderRow.id, fromStatus: "pending", toStatus: "confirmed" },
              })
              .returning({ id: outboxEvents.id });
            if (evt) {
              await tx.execute(sql`SELECT pg_catalog.pg_notify('outbox_events', ${String(evt.id)})`);
            }
          }
        }
      }
    } else if (extracted.kind === "refund_succeeded" && extracted.refundId) {
      await completeRefundInTransaction(tx, {
        restaurantId: tenant.restaurantId,
        refundId: extracted.refundId,
        providerRefundId: extracted.providerRefundId,
        providerReportedAmountMinor: extracted.refundAmountMinor,
        rawMetadata: payload,
      });
    } else if (extracted.kind === "refund_succeeded" && extracted.providerRefundId) {
      const [refundRow] = await tx
        .select({ id: paymentRefunds.id })
        .from(paymentRefunds)
        .where(
          and(
            eq(paymentRefunds.restaurantId, tenant.restaurantId),
            eq(paymentRefunds.provider, input.provider),
            eq(paymentRefunds.providerRefundId, extracted.providerRefundId)
          )
        )
        .limit(1);

      if (refundRow) {
        await completeRefundInTransaction(tx, {
          restaurantId: tenant.restaurantId,
          refundId: refundRow.id,
          providerRefundId: extracted.providerRefundId,
          providerReportedAmountMinor: extracted.refundAmountMinor,
          rawMetadata: payload,
        });
      }
    }

    await markWebhookEventStatus(
      tx,
      tenant.restaurantId,
      input.provider,
      providerEventId,
      "processed",
      payment.id,
      payment.order_id,
      null
    );

    return { status: "processed", eventId: providerEventId };
  });
}

async function markWebhookEventStatus(
  tx: Parameters<Parameters<typeof withTenantTransaction>[1]>[0],
  restaurantId: string,
  provider: string,
  providerEventId: string,
  status: "processed" | "ignored" | "failed",
  paymentId: string | null,
  orderId: string | null,
  errorMessage: string | null
) {
  await tx
    .update(paymentWebhookEvents)
    .set({
      processingStatus: status,
      paymentId,
      orderId,
      errorMessage,
      processedAt: new Date(),
    })
    .where(
      and(
        eq(paymentWebhookEvents.restaurantId, restaurantId),
        eq(paymentWebhookEvents.provider, provider),
        eq(paymentWebhookEvents.providerEventId, providerEventId)
      )
    );
}

interface ExtractedWebhookRefs {
  kind: "payment_succeeded" | "refund_succeeded" | "other";
  providerTransactionId?: string;
  providerRefundId?: string;
  refundId?: string;
  refundAmountMinor?: number;
  metadataRestaurantId?: string;
}

function extractWebhookPaymentRefs(
  provider: SupportedWebhookProvider,
  payload: Record<string, unknown>
): ExtractedWebhookRefs {
  if (provider === "stripe") {
    const type = String(payload.type ?? "");
    const dataObj = (payload.data as { object?: Record<string, unknown> } | undefined)?.object ?? {};
    const metadata = (dataObj.metadata as Record<string, unknown> | undefined) ?? {};
    const metadataRestaurantId =
      typeof metadata.restaurant_id === "string" ? metadata.restaurant_id : undefined;

    if (type === "payment_intent.succeeded") {
      return {
        kind: "payment_succeeded",
        providerTransactionId: typeof dataObj.id === "string" ? dataObj.id : undefined,
        metadataRestaurantId,
      };
    }
    if (type === "refund.updated" || type === "charge.refunded") {
      const refundId = typeof metadata.refund_id === "string" ? metadata.refund_id : undefined;
      return {
        kind: "refund_succeeded",
        providerTransactionId:
          typeof dataObj.payment_intent === "string"
            ? dataObj.payment_intent
            : typeof dataObj.id === "string"
              ? dataObj.id
              : undefined,
        providerRefundId: typeof dataObj.id === "string" ? dataObj.id : undefined,
        refundId,
        refundAmountMinor:
          typeof dataObj.amount === "number" ? dataObj.amount : undefined,
        metadataRestaurantId,
      };
    }
    return { kind: "other", metadataRestaurantId };
  }

  // Razorpay payload structure
  const event = String(payload.event ?? "");
  const payloadNode = (payload.payload as Record<string, unknown> | undefined) ?? {};
  const paymentEntity =
    ((payloadNode.payment as { entity?: Record<string, unknown> } | undefined)?.entity) ?? {};
  const refundEntity =
    ((payloadNode.refund as { entity?: Record<string, unknown> } | undefined)?.entity) ?? {};
  const notes =
    (refundEntity.notes as Record<string, unknown> | undefined) ??
    (paymentEntity.notes as Record<string, unknown> | undefined) ??
    {};
  const metadataRestaurantId =
    typeof notes.restaurant_id === "string" ? notes.restaurant_id : undefined;

  if (event === "payment.captured") {
    return {
      kind: "payment_succeeded",
      providerTransactionId: typeof paymentEntity.id === "string" ? paymentEntity.id : undefined,
      metadataRestaurantId,
    };
  }
  if (event === "refund.processed") {
    return {
      kind: "refund_succeeded",
      providerTransactionId:
        typeof refundEntity.payment_id === "string"
          ? refundEntity.payment_id
          : typeof paymentEntity.id === "string"
            ? paymentEntity.id
            : undefined,
      providerRefundId: typeof refundEntity.id === "string" ? refundEntity.id : undefined,
      refundId: typeof notes.refund_id === "string" ? notes.refund_id : undefined,
      refundAmountMinor:
        typeof refundEntity.amount === "number" ? refundEntity.amount : undefined,
      metadataRestaurantId,
    };
  }
  return { kind: "other", metadataRestaurantId };
}
