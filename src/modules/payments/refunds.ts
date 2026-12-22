import { and, eq, sql } from "drizzle-orm";
import type { TenantTransaction } from "@/db";
import { orders, outboxEvents, paymentRefunds } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { ConflictError, DataIntegrityError, NotFoundError } from "@/server/errors";

export interface CreateRefundReservationInput {
  restaurantId: string;
  paymentId: string;
  requestedAmountMinor: number;
  reason: string;
  idempotencyKey: string;
  actorUserId: string | null;
  actorRole: string;
}

export async function createRefundReservationInTransaction(
  tx: TenantTransaction,
  input: CreateRefundReservationInput
) {
  if (!Number.isInteger(input.requestedAmountMinor) || input.requestedAmountMinor <= 0) {
    throw new ConflictError("Refund amount must be a positive integer");
  }

  const existing = await tx
    .select()
    .from(paymentRefunds)
    .where(
      and(
        eq(paymentRefunds.restaurantId, input.restaurantId),
        eq(paymentRefunds.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);

  if (existing[0]) {
    return { refund: existing[0], idempotentReplay: true };
  }

  // Lock parent payment row exclusively to serialize concurrent refund attempts
  const lockedPayments = await tx.execute<{
    id: string;
    order_id: string;
    provider: string;
    amount_minor: number;
    refunded_amount_minor: number;
    status: string;
  }>(sql`
    SELECT id, order_id, provider, amount_minor, refunded_amount_minor, status
    FROM public.payments
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND id = ${input.paymentId}::pg_catalog.uuid
    FOR UPDATE
  `);

  const payment = lockedPayments.rows[0];
  if (!payment) {
    throw new NotFoundError("Payment record not found");
  }

  if (payment.status !== "paid" && payment.status !== "partially_refunded") {
    throw new ConflictError(`Payment in status '${payment.status}' cannot be refunded`);
  }

  const pendingAgg = await tx.execute<{ pending_minor: string }>(sql`
    SELECT COALESCE(SUM(amount_minor), 0)::pg_catalog.text AS pending_minor
    FROM public.payment_refunds
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND payment_id = ${payment.id}::pg_catalog.uuid
      AND status = 'pending'::public.refund_status_enum
  `);
  const pendingMinor = Number(pendingAgg.rows[0]?.pending_minor ?? 0);

  const remainingSettled = payment.amount_minor - payment.refunded_amount_minor;
  const remainingAvailable = remainingSettled - pendingMinor;

  if (
    input.requestedAmountMinor > remainingSettled ||
    input.requestedAmountMinor > remainingAvailable
  ) {
    throw new ConflictError("Requested refund exceeds remaining refundable balance", {
      requestedAmountMinor: input.requestedAmountMinor,
      remainingAvailable,
    });
  }

  const [inserted] = await tx
    .insert(paymentRefunds)
    .values({
      restaurantId: input.restaurantId,
      paymentId: payment.id,
      orderId: payment.order_id,
      provider: payment.provider,
      idempotencyKey: input.idempotencyKey,
      amountMinor: input.requestedAmountMinor,
      reason: input.reason,
      status: "pending",
      initiatedByUserId: input.actorUserId,
    })
    .returning();

  if (!inserted) {
    throw new DataIntegrityError("Failed to create pending refund reservation");
  }

  await recordAuditLog(tx, {
    restaurantId: input.restaurantId,
    actorUserId: input.actorUserId,
    actorRole: input.actorRole,
    action: "payment.refund_initiated",
    resourceType: "payment_refund",
    resourceId: inserted.id,
    metadata: {
      paymentId: payment.id,
      orderId: payment.order_id,
      amountMinor: input.requestedAmountMinor,
      reason: input.reason,
    },
  });

  return { refund: inserted, idempotentReplay: false };
}

export interface CompleteRefundInput {
  restaurantId: string;
  refundId: string;
  providerRefundId?: string;
  providerReportedAmountMinor?: number;
  rawMetadata?: Record<string, unknown>;
}

/**
 * Completes a refund atomically inside an active tenant-scoped transaction.
 * Authoritative refund amount is read exclusively from the locked `payment_refunds` row.
 */
export async function completeRefundInTransaction(
  tx: TenantTransaction,
  input: CompleteRefundInput
) {
  // 1. Lock refund row exclusively & read authoritative amount_minor
  const lockedRefunds = await tx.execute<{
    id: string;
    payment_id: string;
    order_id: string;
    amount_minor: number;
    status: string;
  }>(sql`
    SELECT id, payment_id, order_id, amount_minor, status
    FROM public.payment_refunds
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND id = ${input.refundId}::pg_catalog.uuid
    FOR UPDATE
  `);

  const refund = lockedRefunds.rows[0];
  if (!refund) {
    throw new NotFoundError("Refund record not found");
  }

  if (refund.status === "succeeded") {
    return {
      alreadySucceeded: true,
      refundId: refund.id,
      amountMinor: refund.amount_minor,
    };
  }

  if (refund.status !== "pending") {
    throw new ConflictError(`Cannot complete refund from status '${refund.status}'`);
  }

  const authoritativeRefundMinor = refund.amount_minor;
  if (
    input.providerReportedAmountMinor !== undefined &&
    input.providerReportedAmountMinor !== authoritativeRefundMinor
  ) {
    throw new DataIntegrityError(
      "Provider reported refund amount does not match locked refund record",
      {
        providerReportedAmountMinor: input.providerReportedAmountMinor,
        authoritativeRefundMinor,
      }
    );
  }

  // 2. Lock parent payment row & verify order ownership + refundable ceiling
  const lockedPayments = await tx.execute<{
    id: string;
    order_id: string;
    amount_minor: number;
    refunded_amount_minor: number;
    status: string;
  }>(sql`
    SELECT id, order_id, amount_minor, refunded_amount_minor, status
    FROM public.payments
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND id = ${refund.payment_id}::pg_catalog.uuid
    FOR UPDATE
  `);

  const payment = lockedPayments.rows[0];
  if (!payment) {
    throw new DataIntegrityError("Missing payment record for refund");
  }
  if (payment.order_id !== refund.order_id) {
    throw new DataIntegrityError("Locked payment does not belong to refund's order");
  }
  if (payment.status !== "paid" && payment.status !== "partially_refunded") {
    throw new ConflictError(`Payment status '${payment.status}' is not refundable`);
  }
  if (payment.refunded_amount_minor + authoritativeRefundMinor > payment.amount_minor) {
    throw new ConflictError("Refund exceeds remaining refundable payment amount");
  }

  // 3. Exactly one pending -> succeeded transition on payment_refunds
  const updatedRefunds = await tx.execute<{ id: string }>(sql`
    UPDATE public.payment_refunds
    SET status             = 'succeeded'::public.refund_status_enum,
        provider_refund_id = COALESCE(provider_refund_id, ${input.providerRefundId ?? null}),
        raw_metadata       = COALESCE(${input.rawMetadata ? JSON.stringify(input.rawMetadata) : null}::pg_catalog.jsonb, raw_metadata),
        updated_at         = pg_catalog.now()
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND id = ${refund.id}::pg_catalog.uuid
      AND status = 'pending'::public.refund_status_enum
    RETURNING id
  `);
  if (updatedRefunds.rows.length !== 1) {
    throw new ConflictError("Refund pending-to-succeeded transition failed");
  }

  // 4. Exactly one payment update using authoritativeRefundMinor
  const updatedPayments = await tx.execute<{
    id: string;
    status: "refunded" | "partially_refunded";
    refunded_amount_minor: number;
  }>(sql`
    UPDATE public.payments
    SET refunded_amount_minor = refunded_amount_minor + ${authoritativeRefundMinor},
        status = CASE
          WHEN (refunded_amount_minor + ${authoritativeRefundMinor}) = amount_minor
            THEN 'refunded'::public.payment_status_enum
          ELSE 'partially_refunded'::public.payment_status_enum
        END,
        updated_at = pg_catalog.now()
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND id = ${payment.id}::pg_catalog.uuid
      AND (refunded_amount_minor + ${authoritativeRefundMinor}) <= amount_minor
    RETURNING id, status, refunded_amount_minor
  `);
  if (updatedPayments.rows.length !== 1) {
    throw new DataIntegrityError("Corresponding payment update failed");
  }

  const newPaymentState = updatedPayments.rows[0]!;

  // 5. Lock order & update orders.payment_status (orders.status stays independent)
  const orderPayments = await tx.execute<{
    amount_minor: number;
    refunded_amount_minor: number;
    status: string;
  }>(sql`
    SELECT amount_minor, refunded_amount_minor, status
    FROM public.payments
    WHERE restaurant_id = ${input.restaurantId}::pg_catalog.uuid
      AND order_id = ${refund.order_id}::pg_catalog.uuid
  `);

  const paidRows = orderPayments.rows.filter(
    (p) =>
      p.status === "paid" ||
      p.status === "partially_refunded" ||
      p.status === "refunded"
  );
  const totalPaid = paidRows.reduce((acc, p) => acc + p.amount_minor, 0);
  const totalRefunded = paidRows.reduce((acc, p) => acc + p.refunded_amount_minor, 0);
  const orderPaymentStatus =
    totalPaid > 0 && totalRefunded >= totalPaid ? "refunded" : "partially_refunded";

  const updatedOrders = await tx
    .update(orders)
    .set({
      paymentStatus: orderPaymentStatus,
      updatedAt: new Date(),
    })
    .where(and(eq(orders.restaurantId, input.restaurantId), eq(orders.id, refund.order_id)))
    .returning({ id: orders.id });

  if (updatedOrders.length !== 1) {
    throw new DataIntegrityError("Order payment_status update failed");
  }

  // 6. Insert payment.refunded outbox event + NOTIFY in same transaction
  const insertedOutbox = await tx
    .insert(outboxEvents)
    .values({
      restaurantId: input.restaurantId,
      aggregateType: "payment",
      aggregateId: payment.id,
      eventType: "payment.refunded",
      payload: {
        orderId: refund.order_id,
        paymentId: payment.id,
        refundId: refund.id,
        amountMinor: authoritativeRefundMinor,
        paymentStatus: newPaymentState.status,
        orderPaymentStatus,
      },
    })
    .returning({ id: outboxEvents.id });

  if (insertedOutbox.length !== 1) {
    throw new DataIntegrityError("Outbox event insertion failed");
  }

  await tx.execute(
    sql`SELECT pg_catalog.pg_notify('outbox_events', ${String(insertedOutbox[0]!.id)})`
  );

  return {
    alreadySucceeded: false,
    refundId: refund.id,
    amountMinor: authoritativeRefundMinor,
    paymentStatus: newPaymentState.status,
    orderPaymentStatus,
    outboxEventId: insertedOutbox[0]!.id,
  };
}

export async function failRefundReservationInTransaction(
  tx: TenantTransaction,
  restaurantId: string,
  refundId: string,
  rawMetadata?: Record<string, unknown>
): Promise<void> {
  await tx
    .update(paymentRefunds)
    .set({
      status: "failed",
      rawMetadata: rawMetadata ?? null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(paymentRefunds.restaurantId, restaurantId),
        eq(paymentRefunds.id, refundId),
        eq(paymentRefunds.status, "pending")
      )
    );
}
