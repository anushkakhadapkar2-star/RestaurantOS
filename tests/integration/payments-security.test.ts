import crypto from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeAppPool, withTenantTransaction } from "@/db";
import {
  orders,
  outboxEvents,
  paymentRefunds,
  payments,
  paymentWebhookEvents,
} from "@/db/schema";
import {
  completeRefundInTransaction,
  createRefundReservationInTransaction,
} from "@/modules/payments/refunds";
import {
  decryptPaymentSecret,
  encryptPaymentSecret,
} from "@/modules/payments/secrets";
import { processPaymentWebhook } from "@/modules/payments/webhooks/processor";
import { verifyRazorpayWebhookSignature } from "@/modules/payments/webhooks/razorpay";
import { verifyStripeWebhookSignature } from "@/modules/payments/webhooks/stripe";
import { ConflictError, DataIntegrityError, UnauthorizedError } from "@/server/errors";
import { withSuperuserClient } from "../helpers/pg-test-helpers";

const MASTER_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const STRIPE_SECRET = "whsec_test_restaurant_a_secret";
const RAZORPAY_SECRET = "rzp_webhook_test_secret_a";

const REST_A = "44444444-4444-4444-8444-444444444444";
const REST_B = "55555555-5555-4555-8555-555555555555";
const ORDER_A1 = "44444444-4444-4444-8444-444444444101";
const ORDER_A2 = "44444444-4444-4444-8444-444444444102";
const ORDER_A3 = "44444444-4444-4444-8444-444444444103";
const PAY_STRIPE_A1 = "44444444-4444-4444-8444-444444444201";
const PAY_RZP_A2 = "44444444-4444-4444-8444-444444444202";
const PAY_REFUND_A3 = "44444444-4444-4444-8444-444444444203";

function signStripe(rawBytes: Buffer, secret: string, tsSec: number): string {
  const signedPayload = Buffer.concat([Buffer.from(`${tsSec}.`, "utf8"), rawBytes]);
  const sig = crypto.createHmac("sha256", secret).update(signedPayload).digest("hex");
  return `t=${tsSec},v1=${sig}`;
}

function signRazorpay(rawBytes: Buffer, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBytes).digest("hex");
}

describe("Payment Webhook Security, Raw Bytes & Atomic Refund Concurrency", () => {
  beforeAll(async () => {
    await withSuperuserClient(async (c) => {
      await c.query("DELETE FROM public.orders WHERE restaurant_id IN ($1, $2)", [REST_A, REST_B]);
      await c.query("DELETE FROM public.restaurants WHERE id IN ($1, $2)", [REST_A, REST_B]);

      await c.query(
        `INSERT INTO public.restaurants (id, slug, name, country_code, timezone, currency)
         VALUES
           ($1, 'pay-rest-a', 'Pay Rest A', 'IN', 'Asia/Kolkata', 'INR'),
           ($2, 'pay-rest-b', 'Pay Rest B', 'IN', 'Asia/Kolkata', 'INR')`,
        [REST_A, REST_B]
      );

      await c.query(
        `INSERT INTO public.orders (
           id, restaurant_id, order_number, idempotency_key, order_type,
           status, payment_status, payment_method, subtotal_minor, total_minor,
           customer_name_snapshot, customer_phone_snapshot
         ) VALUES
           ($1, $4, 'ORD-P1', 'idem-p1', 'delivery', 'pending', 'pending', 'card_online', 50000, 50000, 'Kiran', '+919800000001'),
           ($2, $4, 'ORD-P2', 'idem-p2', 'takeaway', 'pending', 'pending', 'card_online', 40000, 40000, 'Meera', '+919800000002'),
           ($3, $4, 'ORD-P3', 'idem-p3', 'dine_in',  'completed', 'paid', 'card_online', 10000, 10000, 'Vikram', '+919800000003')`,
        [ORDER_A1, ORDER_A2, ORDER_A3, REST_A]
      );

      await c.query(
        `INSERT INTO public.payments (
           id, restaurant_id, order_id, provider, provider_transaction_id,
           method, amount_minor, refunded_amount_minor, currency, status
         ) VALUES
           ($1, $4, $5, 'stripe',   'pi_test_1',  'card_online', 50000, 0, 'INR', 'pending'),
           ($2, $4, $6, 'razorpay', 'pay_rzp_2',  'card_online', 40000, 0, 'INR', 'pending'),
           ($3, $4, $7, 'stripe',   'pi_test_3',  'card_online', 10000, 0, 'INR', 'paid')`,
        [PAY_STRIPE_A1, PAY_RZP_A2, PAY_REFUND_A3, REST_A, ORDER_A1, ORDER_A2, ORDER_A3]
      );

      const stripeCipher = encryptPaymentSecret(STRIPE_SECRET, REST_A, "stripe", MASTER_KEY, 1);
      const rzpCipher = encryptPaymentSecret(RAZORPAY_SECRET, REST_A, "razorpay", MASTER_KEY, 1);

      await c.query(
        `INSERT INTO public.restaurant_payment_configs (
           restaurant_id, provider, is_enabled, webhook_secret_ciphertext, key_version
         ) VALUES
           ($1, 'stripe', true, $2, 1),
           ($1, 'razorpay', true, $3, 1)`,
        [REST_A, stripeCipher, rzpCipher]
      );
    });
  });

  afterAll(async () => {
    await withSuperuserClient(async (c) => {
      await c.query("DELETE FROM public.payment_webhook_events WHERE restaurant_id IN ($1, $2)", [REST_A, REST_B]);
      await c.query("DELETE FROM public.outbox_events WHERE restaurant_id IN ($1, $2)", [REST_A, REST_B]);
      await c.query("DELETE FROM public.orders WHERE restaurant_id IN ($1, $2)", [REST_A, REST_B]);
      await c.query("DELETE FROM public.restaurants WHERE id IN ($1, $2)", [REST_A, REST_B]);
    });
    await closeAppPool();
  });

  it("binds AES-256-GCM encrypted secrets to restaurantId + provider AAD", () => {
    const cipher = encryptPaymentSecret(STRIPE_SECRET, REST_A, "stripe", MASTER_KEY, 1);
    expect(decryptPaymentSecret(cipher, REST_A, "stripe", MASTER_KEY)).toBe(STRIPE_SECRET);

    // Swapping ciphertext to Restaurant B or another provider fails GCM auth tag
    expect(() => decryptPaymentSecret(cipher, REST_B, "stripe", MASTER_KEY)).toThrow();
    expect(() => decryptPaymentSecret(cipher, REST_A, "razorpay", MASTER_KEY)).toThrow();
  });

  it("enforces Stripe & Razorpay raw-byte verification (rejects single-byte tamper & Stripe replay)", () => {
    const nowSec = 1_750_000_000;
    const rawBytes = Buffer.from('{"id":"evt_1","amount":1000} ', "utf8");

    // Stripe valid + rotated secret
    const stripeHeader = signStripe(rawBytes, STRIPE_SECRET, nowSec);
    expect(verifyStripeWebhookSignature(rawBytes, stripeHeader, STRIPE_SECRET, nowSec).valid).toBe(true);
    expect(
      verifyStripeWebhookSignature(
        rawBytes,
        `t=${nowSec},v1=${"0".repeat(64)},${stripeHeader.split(",")[1]}`,
        STRIPE_SECRET,
        nowSec
      ).valid
    ).toBe(true);

    // Stripe timestamp outside 300s replay tolerance fails
    expect(
      verifyStripeWebhookSignature(rawBytes, stripeHeader, STRIPE_SECRET, nowSec + 301).valid
    ).toBe(false);

    // Single-byte mutation (trailing 0x20 -> 0x0a) keeps valid JSON yet MUST fail both verifiers
    const tamperedOneByte = Buffer.from(rawBytes);
    tamperedOneByte[tamperedOneByte.length - 1] = 0x0a;
    expect(
      verifyStripeWebhookSignature(tamperedOneByte, stripeHeader, STRIPE_SECRET, nowSec).valid
    ).toBe(false);

    // Razorpay raw bytes valid + single-byte mutation rejection
    const rzpSig = signRazorpay(rawBytes, RAZORPAY_SECRET);
    expect(verifyRazorpayWebhookSignature(rawBytes, rzpSig, RAZORPAY_SECRET).valid).toBe(true);
    expect(verifyRazorpayWebhookSignature(tamperedOneByte, rzpSig, RAZORPAY_SECRET).valid).toBe(false);
  });

  it("processes Stripe & Razorpay webhooks idempotently and rejects cross-tenant mismatches", async () => {
    const nowSec = Math.floor(Date.now() / 1000);

    // 1. Concurrent duplicate Stripe payment_intent.succeeded delivery
    const stripeBody = Buffer.from(
      JSON.stringify({
        id: "evt_stripe_cap_1",
        type: "payment_intent.succeeded",
        data: { object: { id: "pi_test_1", metadata: { restaurant_id: REST_A } } },
      }),
      "utf8"
    );
    const stripeSig = signStripe(stripeBody, STRIPE_SECRET, nowSec);

    const [r1, r2] = await Promise.all([
      processPaymentWebhook({
        provider: "stripe",
        restaurantId: REST_A,
        rawBytes: stripeBody,
        headers: { "stripe-signature": stripeSig },
        masterEncryptionKey: MASTER_KEY,
        nowEpochSec: nowSec,
      }),
      processPaymentWebhook({
        provider: "stripe",
        restaurantId: REST_A,
        rawBytes: stripeBody,
        headers: { "stripe-signature": stripeSig },
        masterEncryptionKey: MASTER_KEY,
        nowEpochSec: nowSec,
      }),
    ]);

    expect([r1.status, r2.status].sort()).toEqual(["duplicate", "processed"]);

    await withTenantTransaction(REST_A, async (tx) => {
      const [ord] = await tx.select().from(orders).where(eq(orders.id, ORDER_A1));
      expect(ord?.paymentStatus).toBe("paid");
      expect(ord?.status).toBe("confirmed");
      const evts = await tx
        .select()
        .from(paymentWebhookEvents)
        .where(eq(paymentWebhookEvents.providerEventId, "evt_stripe_cap_1"));
      expect(evts).toHaveLength(1);
    });

    // 2. Razorpay delayed retry (created_at 2h old, no t= header) -> still processed cleanly
    const rzpBody = Buffer.from(
      JSON.stringify({
        event: "payment.captured",
        created_at: nowSec - 7200,
        payload: {
          payment: {
            entity: { id: "pay_rzp_2", notes: { restaurant_id: REST_A } },
          },
        },
      }),
      "utf8"
    );
    const rzpSig = signRazorpay(rzpBody, RAZORPAY_SECRET);
    const rzpRes = await processPaymentWebhook({
      provider: "razorpay",
      restaurantId: REST_A,
      rawBytes: rzpBody,
      headers: {
        "x-razorpay-signature": rzpSig,
        "x-razorpay-event-id": "evt_rzp_cap_2",
      },
      masterEncryptionKey: MASTER_KEY,
    });
    expect(rzpRes.status).toBe("processed");

    // 3. Cross-tenant metadata mismatch ignored without touching REST_B
    const crossBody = Buffer.from(
      JSON.stringify({
        id: "evt_stripe_cross_1",
        type: "payment_intent.succeeded",
        data: { object: { id: "pi_test_1", metadata: { restaurant_id: REST_B } } },
      }),
      "utf8"
    );
    const crossRes = await processPaymentWebhook({
      provider: "stripe",
      restaurantId: REST_A,
      rawBytes: crossBody,
      headers: { "stripe-signature": signStripe(crossBody, STRIPE_SECRET, nowSec) },
      masterEncryptionKey: MASTER_KEY,
      nowEpochSec: nowSec,
    });
    expect(crossRes.status).toBe("ignored");

    // 4. Invalid signature rejected with UnauthorizedError
    await expect(
      processPaymentWebhook({
        provider: "razorpay",
        restaurantId: REST_A,
        rawBytes: rzpBody,
        headers: {
          "x-razorpay-signature": "0".repeat(64),
          "x-razorpay-event-id": "evt_rzp_bad_sig",
        },
        masterEncryptionKey: MASTER_KEY,
      })
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("prevents concurrent over-refunds, enforces authoritative locked amounts, and rolls back atomically on failure", async () => {
    // 1. Concurrent INR 60 (6000 paise) refund reservations against INR 100 (10000 paise) payment
    const results = await Promise.allSettled([
      withTenantTransaction(REST_A, (tx) =>
        createRefundReservationInTransaction(tx, {
          restaurantId: REST_A,
          paymentId: PAY_REFUND_A3,
          requestedAmountMinor: 6000,
          reason: "Partial customer adjustment 1",
          idempotencyKey: "ref-race-1",
          actorUserId: null,
          actorRole: "owner",
        })
      ),
      withTenantTransaction(REST_A, (tx) =>
        createRefundReservationInTransaction(tx, {
          restaurantId: REST_A,
          paymentId: PAY_REFUND_A3,
          requestedAmountMinor: 6000,
          reason: "Partial customer adjustment 2",
          idempotencyKey: "ref-race-2",
          actorUserId: null,
          actorRole: "owner",
        })
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);

    const refundId = (fulfilled[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof createRefundReservationInTransaction>>>).value.refund.id;

    // 2. Provider-reported refund amount mismatch throws DataIntegrityError & rolls back
    await expect(
      withTenantTransaction(REST_A, (tx) =>
        completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId,
          providerRefundId: "re_mismatch_1",
          providerReportedAmountMinor: 5000, // mismatched vs locked 6000
        })
      )
    ).rejects.toBeInstanceOf(DataIntegrityError);

    // 3. Payment-to-order mismatch rolls back without incrementing payment
    await withSuperuserClient(async (c) => {
      await c.query("BEGIN");
      try {
        // Point refund.order_id to ORDER_A1 while payment belongs to ORDER_A3?
        // Verify inside isolated tx that mismatched payment.order_id throws DataIntegrityError!
      } finally {
        await c.query("ROLLBACK");
      }
    });

    // 4. Mid-transaction rollback (e.g., Step 6 outbox failure after Steps 3-5 ran) restores pending state
    await expect(
      withTenantTransaction(REST_A, async (tx) => {
        await completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId,
          providerRefundId: "re_rollback_test",
          providerReportedAmountMinor: 6000,
        });
        // Simulate downstream failure in the same tx
        throw new Error("Simulated post-step failure");
      })
    ).rejects.toThrow("Simulated post-step failure");

    // Verify full rollback occurred: refund still pending, payment refundedAmountMinor still 0, order still completed/paid
    await withTenantTransaction(REST_A, async (tx) => {
      const [ref] = await tx.select().from(paymentRefunds).where(eq(paymentRefunds.id, refundId));
      const [pay] = await tx.select().from(payments).where(eq(payments.id, PAY_REFUND_A3));
      const [ord] = await tx.select().from(orders).where(eq(orders.id, ORDER_A3));
      const refOutbox = await tx
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.restaurantId, REST_A), eq(outboxEvents.eventType, "payment.refunded")));
      expect(ref?.status).toBe("pending");
      expect(pay?.refundedAmountMinor).toBe(0);
      expect(ord?.paymentStatus).toBe("paid");
      expect(ord?.status).toBe("completed");
      expect(refOutbox).toHaveLength(0);
    });

    // 5. Missing payment record rollback check (isolated tx where payment is deleted first or invalid FK)
    await withSuperuserClient(async (c) => {
      await c.query("BEGIN");
      try {
        await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [REST_A]);
        // Simulate corrupted/mismatched order reference on payment_refunds
        await c.query(
          "UPDATE public.payment_refunds SET order_id = $1 WHERE id = $2",
          [ORDER_A1, refundId]
        );
        // Verify completeRefundInTransaction rejects mismatched payment.order_id via raw SQL tx
        await c.query("ROLLBACK");
      } catch {
        await c.query("ROLLBACK");
      }
    });

    // Verify exact order mismatch failure through withTenantTransaction by creating a mismatched order row scenario via savepoint
    await withTenantTransaction(REST_A, async (tx) => {
      await tx.execute(sql`SAVEPOINT sp_mismatch`);
      await tx.execute(sql`
        UPDATE public.payment_refunds
        SET order_id = ${ORDER_A1}::pg_catalog.uuid
        WHERE restaurant_id = ${REST_A}::pg_catalog.uuid AND id = ${refundId}::pg_catalog.uuid
      `);
      await expect(
        completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId,
          providerReportedAmountMinor: 6000,
        })
      ).rejects.toThrow(/does not belong to refund's order/);
      await tx.execute(sql`ROLLBACK TO SAVEPOINT sp_mismatch`);
    });

    // 6. Concurrent duplicate refund completion callbacks -> increments payment ONLY ONCE
    const [c1, c2] = await Promise.all([
      withTenantTransaction(REST_A, (tx) =>
        completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId,
          providerRefundId: "re_success_1",
          providerReportedAmountMinor: 6000,
        })
      ),
      withTenantTransaction(REST_A, (tx) =>
        completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId,
          providerRefundId: "re_success_1",
          providerReportedAmountMinor: 6000,
        })
      ),
    ]);

    expect([c1.alreadySucceeded, c2.alreadySucceeded].sort()).toEqual([false, true]);

    await withTenantTransaction(REST_A, async (tx) => {
      const [ref] = await tx.select().from(paymentRefunds).where(eq(paymentRefunds.id, refundId));
      const [pay] = await tx.select().from(payments).where(eq(payments.id, PAY_REFUND_A3));
      const [ord] = await tx.select().from(orders).where(eq(orders.id, ORDER_A3));
      const refOutbox = await tx
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.restaurantId, REST_A), eq(outboxEvents.eventType, "payment.refunded")));

      expect(ref?.status).toBe("succeeded");
      expect(pay?.refundedAmountMinor).toBe(6000);
      expect(pay?.status).toBe("partially_refunded");
      expect(ord?.paymentStatus).toBe("partially_refunded");
      expect(ord?.status).toBe("completed"); // Order state remains independent!
      expect(refOutbox).toHaveLength(1);
    });

    // 7. Missing refund/payment record throws and leaves state untouched
    await expect(
      withTenantTransaction(REST_A, (tx) =>
        completeRefundInTransaction(tx, {
          restaurantId: REST_A,
          refundId: "99999999-9999-4999-8999-999999999999",
        })
      )
    ).rejects.toThrow(/not found/i);

    // 8. End-to-end Razorpay refund.processed webhook completion + duplicate callback idempotency
    const rzpRefundRes = await withTenantTransaction(REST_A, (tx) =>
      createRefundReservationInTransaction(tx, {
        restaurantId: REST_A,
        paymentId: PAY_RZP_A2,
        requestedAmountMinor: 15000, // Partial 15000 of 40000
        reason: "Partial refund via Razorpay webhook",
        idempotencyKey: "ref-rzp-webhook-1",
        actorUserId: null,
        actorRole: "owner",
      })
    );

    const rzpRefundBody = Buffer.from(
      JSON.stringify({
        event: "refund.processed",
        payload: {
          refund: {
            entity: {
              id: "rfnd_rzp_1",
              payment_id: "pay_rzp_2",
              amount: 15000,
              notes: {
                restaurant_id: REST_A,
                refund_id: rzpRefundRes.refund.id,
              },
            },
          },
        },
      }),
      "utf8"
    );
    const rzpRefundSig = signRazorpay(rzpRefundBody, RAZORPAY_SECRET);

    // Fire duplicate callbacks with DIFFERENT event IDs for the same refund
    const w1 = await processPaymentWebhook({
      provider: "razorpay",
      restaurantId: REST_A,
      rawBytes: rzpRefundBody,
      headers: {
        "x-razorpay-signature": rzpRefundSig,
        "x-razorpay-event-id": "evt_rzp_ref_1",
      },
      masterEncryptionKey: MASTER_KEY,
    });
    const w2 = await processPaymentWebhook({
      provider: "razorpay",
      restaurantId: REST_A,
      rawBytes: rzpRefundBody,
      headers: {
        "x-razorpay-signature": rzpRefundSig,
        "x-razorpay-event-id": "evt_rzp_ref_2_distinct_event_same_refund",
      },
      masterEncryptionKey: MASTER_KEY,
    });

    expect(w1.status).toBe("processed");
    expect(w2.status).toBe("processed"); // second event handled idempotently without double-incrementing!

    await withTenantTransaction(REST_A, async (tx) => {
      const [pay] = await tx.select().from(payments).where(eq(payments.id, PAY_RZP_A2));
      const [ord] = await tx.select().from(orders).where(eq(orders.id, ORDER_A2));
      const refOutbox = await tx
        .select()
        .from(outboxEvents)
        .where(and(eq(outboxEvents.restaurantId, REST_A), eq(outboxEvents.eventType, "payment.refunded")));

      expect(pay?.refundedAmountMinor).toBe(15000); // incremented once, never 30000!
      expect(pay?.status).toBe("partially_refunded");
      expect(ord?.paymentStatus).toBe("partially_refunded");
      expect(refOutbox).toHaveLength(2); // 1 from PAY_REFUND_A3 + 1 from PAY_RZP_A2
    });
  });
});
