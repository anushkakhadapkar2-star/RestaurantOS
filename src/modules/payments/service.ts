import crypto from "node:crypto";
import Razorpay from "razorpay";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import { orders, payments, restaurantPaymentConfigs } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { emitRealtimeEvent } from "@/modules/realtime/emitter";
import { decryptPaymentSecret, encryptPaymentSecret } from "@/modules/payments/secrets";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export interface RazorpayOrderCreateResult {
  mode: "razorpay_live_or_test" | "development_adapter";
  keyId: string | null;
  razorpayOrderId: string;
  amountMinor: number;
  currency: string;
  orderNumber: string;
}

export interface ResolvedRazorpayMerchantConfig {
  keyId: string | null;
  keySecret: string | null;
  isConfigured: boolean;
  devAdapterAllowed: boolean;
  mode: "live" | "test" | "none";
  source: "db" | "env" | "none";
}

export interface AdminPaymentGatewayDTO {
  provider: "razorpay";
  isEnabled: boolean;
  keyIdPublic: string | null;
  hasApiSecret: boolean;
  hasWebhookSecret: boolean;
  mode: "live" | "test" | "none";
  source: "db" | "env" | "none";
}

export function resolvePaymentMasterKey(): string | null {
  return (
    process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim() ||
    null
  );
}

export function getRazorpayConfig(): ResolvedRazorpayMerchantConfig {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || null;
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || null;
  const isConfigured = Boolean(keyId && keySecret);
  const devAdapterAllowed =
    process.env.NODE_ENV !== "production" && process.env.PAYMENT_PROVIDER === "razorpay";
  const mode = keyId?.startsWith("rzp_live_") ? "live" : isConfigured ? "test" : "none";
  return {
    keyId,
    keySecret,
    isConfigured,
    devAdapterAllowed,
    mode,
    source: isConfigured ? "env" : "none",
  };
}

/**
 * Resolves the active Razorpay credentials for a restaurant:
 * prefers an enabled encrypted DB record in `restaurant_payment_configs`,
 * and falls back to environment variables if no DB config record exists yet.
 */
export async function resolveRazorpayMerchantConfig(
  restaurantId: string,
  txClient?: Parameters<Parameters<typeof withTenantTransaction>[1]>[0]
): Promise<ResolvedRazorpayMerchantConfig> {
  const readFromTx = async (
    tx: Parameters<Parameters<typeof withTenantTransaction>[1]>[0]
  ): Promise<ResolvedRazorpayMerchantConfig> => {
    const [row] = await tx
      .select()
      .from(restaurantPaymentConfigs)
      .where(
        and(
          eq(restaurantPaymentConfigs.restaurantId, restaurantId),
          eq(restaurantPaymentConfigs.provider, "razorpay")
        )
      )
      .limit(1);

    if (row) {
      if (!row.isEnabled) {
        return {
          keyId: null,
          keySecret: null,
          isConfigured: false,
          devAdapterAllowed: false,
          mode: "none",
          source: "db",
        };
      }

      const masterKey = resolvePaymentMasterKey();
      const keyId = row.keyIdPublic?.trim() || null;
      let keySecret: string | null = null;
      if (row.apiSecretCiphertext && masterKey) {
        keySecret = decryptPaymentSecret(
          row.apiSecretCiphertext,
          restaurantId,
          "razorpay",
          masterKey
        );
      }
      const isConfigured = Boolean(keyId && keySecret);
      return {
        keyId,
        keySecret,
        isConfigured,
        devAdapterAllowed: false,
        mode: keyId?.startsWith("rzp_live_") ? "live" : isConfigured ? "test" : "none",
        source: "db",
      };
    }

    return getRazorpayConfig();
  };

  if (txClient) {
    return readFromTx(txClient);
  }
  return withTenantTransaction(restaurantId, readFromTx);
}

export async function getAdminPaymentGatewayConfig(
  restaurantId: string
): Promise<AdminPaymentGatewayDTO> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [row] = await tx
      .select()
      .from(restaurantPaymentConfigs)
      .where(
        and(
          eq(restaurantPaymentConfigs.restaurantId, restaurantId),
          eq(restaurantPaymentConfigs.provider, "razorpay")
        )
      )
      .limit(1);

    if (row) {
      const keyId = row.keyIdPublic?.trim() || null;
      const hasSecret = Boolean(row.apiSecretCiphertext);
      const configured = row.isEnabled && Boolean(keyId && hasSecret);
      return {
        provider: "razorpay",
        isEnabled: row.isEnabled,
        keyIdPublic: keyId,
        hasApiSecret: hasSecret,
        hasWebhookSecret: Boolean(row.webhookSecretCiphertext),
        mode: configured ? (keyId!.startsWith("rzp_live_") ? "live" : "test") : "none",
        source: "db",
      };
    }

    const envCfg = getRazorpayConfig();
    return {
      provider: "razorpay",
      isEnabled: envCfg.isConfigured,
      keyIdPublic: envCfg.keyId,
      hasApiSecret: Boolean(envCfg.keySecret),
      hasWebhookSecret: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
      mode: envCfg.mode,
      source: envCfg.isConfigured ? "env" : "none",
    };
  });
}

export const updateAdminRazorpayConfigSchema = z.object({
  isEnabled: z.boolean(),
  keyIdPublic: z.string().trim().max(255).optional().nullable(),
  apiSecret: z.string().trim().max(512).optional().nullable(),
  webhookSecret: z.string().trim().max(512).optional().nullable(),
});

export async function upsertAdminRazorpayConfig(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
): Promise<AdminPaymentGatewayDTO> {
  const input = updateAdminRazorpayConfigSchema.parse(rawInput);
  const masterKey = resolvePaymentMasterKey();
  if (!masterKey) {
    throw new ValidationError(
      "Server encryption key (PAYMENT_CREDENTIALS_ENCRYPTION_KEY or BETTER_AUTH_SECRET) is missing"
    );
  }

  return withTenantTransaction(restaurantId, async (tx) => {
    const [existing] = await tx
      .select()
      .from(restaurantPaymentConfigs)
      .where(
        and(
          eq(restaurantPaymentConfigs.restaurantId, restaurantId),
          eq(restaurantPaymentConfigs.provider, "razorpay")
        )
      )
      .limit(1);

    const nextKeyId =
      input.keyIdPublic !== undefined
        ? input.keyIdPublic?.trim() || null
        : existing?.keyIdPublic ?? process.env.RAZORPAY_KEY_ID?.trim() ?? null;

    if (input.isEnabled) {
      if (!nextKeyId || !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(nextKeyId)) {
        throw new ValidationError(
          "Enter a valid Razorpay Key ID starting with rzp_test_ or rzp_live_ to enable online payments"
        );
      }
    }

    let nextApiCiphertext = existing?.apiSecretCiphertext ?? null;
    if (input.apiSecret && input.apiSecret.trim()) {
      nextApiCiphertext = encryptPaymentSecret(
        input.apiSecret.trim(),
        restaurantId,
        "razorpay",
        masterKey,
        existing?.keyVersion ?? 1
      );
    } else if (!nextApiCiphertext && process.env.RAZORPAY_KEY_SECRET?.trim()) {
      nextApiCiphertext = encryptPaymentSecret(
        process.env.RAZORPAY_KEY_SECRET.trim(),
        restaurantId,
        "razorpay",
        masterKey,
        existing?.keyVersion ?? 1
      );
    }

    if (input.isEnabled && !nextApiCiphertext) {
      throw new ValidationError(
        "Enter your Razorpay Key Secret to enable live/test online card checkout"
      );
    }

    let nextWebhookCiphertext = existing?.webhookSecretCiphertext ?? null;
    if (input.webhookSecret && input.webhookSecret.trim()) {
      nextWebhookCiphertext = encryptPaymentSecret(
        input.webhookSecret.trim(),
        restaurantId,
        "razorpay",
        masterKey,
        existing?.keyVersion ?? 1
      );
    } else if (!nextWebhookCiphertext) {
      const envWh = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
      const placeholderOrFallback = envWh || crypto.randomBytes(24).toString("hex");
      nextWebhookCiphertext = encryptPaymentSecret(
        placeholderOrFallback,
        restaurantId,
        "razorpay",
        masterKey,
        existing?.keyVersion ?? 1
      );
    }

    const now = new Date();
    await tx
      .insert(restaurantPaymentConfigs)
      .values({
        restaurantId,
        provider: "razorpay",
        isEnabled: input.isEnabled,
        keyIdPublic: nextKeyId,
        apiSecretCiphertext: nextApiCiphertext,
        webhookSecretCiphertext: nextWebhookCiphertext,
        keyVersion: 1,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [restaurantPaymentConfigs.restaurantId, restaurantPaymentConfigs.provider],
        set: {
          isEnabled: input.isEnabled,
          keyIdPublic: nextKeyId,
          apiSecretCiphertext: nextApiCiphertext,
          webhookSecretCiphertext: nextWebhookCiphertext,
          updatedAt: now,
        },
      });

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "settings.payment_gateway_updated",
      resourceType: "restaurant_payment_configs",
      resourceId: restaurantId,
      metadata: {
        provider: "razorpay",
        isEnabled: input.isEnabled,
        hasKeyId: Boolean(nextKeyId),
        mode: nextKeyId?.startsWith("rzp_live_") ? "live" : nextKeyId ? "test" : "none",
      },
    });

    const configured = input.isEnabled && Boolean(nextKeyId && nextApiCiphertext);
    return {
      provider: "razorpay",
      isEnabled: input.isEnabled,
      keyIdPublic: nextKeyId,
      hasApiSecret: Boolean(nextApiCiphertext),
      hasWebhookSecret: Boolean(nextWebhookCiphertext),
      mode: configured ? (nextKeyId!.startsWith("rzp_live_") ? "live" : "test") : "none",
      source: "db",
    };
  });
}

export async function createRazorpayOrderForCustomerOrder(
  restaurantId: string,
  orderNumber: string
): Promise<RazorpayOrderCreateResult> {
  const cfg = await resolveRazorpayMerchantConfig(restaurantId);
  if (!cfg.isConfigured && !cfg.devAdapterAllowed) {
    throw new ValidationError(
      "Razorpay merchant credentials are not configured. Enable them in Admin → Settings."
    );
  }

  return withTenantTransaction(restaurantId, async (tx) => {
    const cleanNum = orderNumber.trim().toUpperCase();
    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.orderNumber, cleanNum)))
      .limit(1);

    if (!orderRow) throw new NotFoundError("Order not found");
    if (orderRow.status === "cancelled") {
      throw new ConflictError("Cannot initiate payment for a cancelled order");
    }
    if (orderRow.paymentStatus === "paid") {
      throw new ConflictError("Order is already paid");
    }

    let rzpOrderId: string;
    let mode: RazorpayOrderCreateResult["mode"];

    if (cfg.isConfigured) {
      const client = new Razorpay({
        key_id: cfg.keyId!,
        key_secret: cfg.keySecret!,
      });
      const rzpOrd = await client.orders.create({
        amount: orderRow.totalMinor,
        currency: "INR",
        receipt: orderRow.orderNumber,
        notes: {
          restaurantId,
          orderId: orderRow.id,
          orderNumber: orderRow.orderNumber,
        },
      });
      rzpOrderId = rzpOrd.id;
      mode = "razorpay_live_or_test";
    } else {
      rzpOrderId = `order_dev_${crypto.randomBytes(8).toString("hex")}`;
      mode = "development_adapter";
    }

    await tx
      .update(payments)
      .set({
        provider: "razorpay",
        providerTransactionId: rzpOrderId,
        status: "pending",
        updatedAt: new Date(),
      })
      .where(and(eq(payments.restaurantId, restaurantId), eq(payments.orderId, orderRow.id)));

    return {
      mode,
      keyId: cfg.keyId,
      razorpayOrderId: rzpOrderId,
      amountMinor: orderRow.totalMinor,
      currency: "INR",
      orderNumber: orderRow.orderNumber,
    };
  });
}

export const verifyRazorpaySchema = z.object({
  orderNumber: z.string().trim().min(2),
  razorpayOrderId: z.string().trim().min(3),
  razorpayPaymentId: z.string().trim().min(3),
  razorpaySignature: z.string().trim().min(16),
});

export async function verifyRazorpayCustomerPayment(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string | null; role: string }
) {
  const input = verifyRazorpaySchema.parse(rawInput);
  const cfg = await resolveRazorpayMerchantConfig(restaurantId);

  if (!cfg.isConfigured && !cfg.devAdapterAllowed) {
    throw new ValidationError("Razorpay is not configured for this restaurant");
  }

  // Never trust client success flags without HMAC signature verification
  const secretToVerify = cfg.keySecret || `dev_adapter_secret_${process.env.BETTER_AUTH_SECRET || "local"}`;
  const payload = `${input.razorpayOrderId}|${input.razorpayPaymentId}`;
  const expectedSig = crypto
    .createHmac("sha256", secretToVerify)
    .update(payload)
    .digest("hex");

  const sigBufA = Buffer.from(expectedSig, "utf8");
  const sigBufB = Buffer.from(input.razorpaySignature.trim(), "utf8");
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    throw new ValidationError("Invalid Razorpay payment signature");
  }

  const dto = await withTenantTransaction(restaurantId, async (tx) => {
    const cleanNum = input.orderNumber.trim().toUpperCase();
    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.orderNumber, cleanNum)))
      .limit(1);
    if (!orderRow) throw new NotFoundError("Order not found");

    const now = new Date();
    const receiptNumber = `RZP-${Date.now().toString().slice(-6)}`;

    await tx
      .update(payments)
      .set({
        provider: "razorpay",
        providerTransactionId: input.razorpayPaymentId,
        receiptNumber,
        status: "paid",
        rawMetadata: {
          razorpayOrderId: input.razorpayOrderId,
          razorpayPaymentId: input.razorpayPaymentId,
          verifiedAt: now.toISOString(),
        },
        updatedAt: now,
      })
      .where(and(eq(payments.restaurantId, restaurantId), eq(payments.orderId, orderRow.id)));

    const [updatedOrder] = await tx
      .update(orders)
      .set({
        paymentStatus: "paid",
        status: orderRow.status === "pending" ? "confirmed" : orderRow.status,
        acceptedAt: orderRow.acceptedAt ?? now,
        updatedAt: now,
      })
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderRow.id)))
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "payment.razorpay_verified",
      resourceType: "order",
      resourceId: orderRow.id,
      metadata: {
        orderNumber: orderRow.orderNumber,
        razorpayPaymentId: input.razorpayPaymentId,
        amountMinor: orderRow.totalMinor,
      },
    });

    return updatedOrder!;
  });

  emitRealtimeEvent({
    restaurantId,
    rooms: [`restaurant:${restaurantId}:admin`, `order:${dto.orderNumber}`],
    event: "table:payment_updated",
    data: { orderNumber: dto.orderNumber, paymentStatus: "paid" },
  });

  return dto;
}

export async function listCustomerPaymentHistory(
  restaurantId: string,
  userId: string
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const userOrders = await tx
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderType: orders.orderType,
        totalMinor: orders.totalMinor,
        paymentStatus: orders.paymentStatus,
        paymentMethod: orders.paymentMethod,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.userId, userId)))
      .orderBy(desc(orders.createdAt))
      .limit(50);

    return userOrders.map((o) => ({
      orderId: o.id,
      orderNumber: o.orderNumber,
      orderType: o.orderType,
      amountMinor: o.totalMinor,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      createdAtIso: o.createdAt.toISOString(),
    }));
  });
}

export async function listAdminPaymentReports(restaurantId: string) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const payRows = await tx
      .select()
      .from(payments)
      .where(eq(payments.restaurantId, restaurantId))
      .orderBy(desc(payments.createdAt))
      .limit(200);

    return payRows.map((p) => ({
      id: p.id,
      orderId: p.orderId,
      tableSessionId: p.tableSessionId,
      provider: p.provider,
      providerTransactionId: p.providerTransactionId,
      method: p.method,
      paymentChannel: p.paymentChannel,
      receiptNumber: p.receiptNumber,
      amountMinor: p.amountMinor,
      refundedAmountMinor: p.refundedAmountMinor,
      currency: p.currency,
      status: p.status,
      createdAtIso: p.createdAt.toISOString(),
    }));
  });
}
