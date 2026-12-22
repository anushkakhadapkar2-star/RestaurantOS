import crypto from "node:crypto";

export interface StripeVerificationResult {
  valid: boolean;
  reason?: string;
  timestampSec?: number;
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<epoch>,v1=<hex>...`) against exact
 * untouched wire bytes (`${t}.${rawBytes}`) and enforces a <= 300s timestamp replay window.
 */
export function verifyStripeWebhookSignature(
  rawBytes: Buffer,
  signatureHeader: string | null | undefined,
  webhookSecret: string,
  nowEpochSec: number = Math.floor(Date.now() / 1000),
  toleranceSec = 300
): StripeVerificationResult {
  if (!signatureHeader || !webhookSecret || rawBytes.byteLength === 0) {
    return { valid: false, reason: "Missing Stripe signature, secret, or payload" };
  }

  let timestampStr: string | null = null;
  const v1HexSignatures: string[] = [];

  for (const segment of signatureHeader.split(",")) {
    const eqIdx = segment.indexOf("=");
    if (eqIdx === -1) continue;
    const key = segment.slice(0, eqIdx).trim();
    const value = segment.slice(eqIdx + 1).trim();
    if (key === "t" && timestampStr === null) {
      timestampStr = value;
    } else if (key === "v1" && value) {
      v1HexSignatures.push(value);
    }
  }

  if (!timestampStr || !/^\d+$/.test(timestampStr) || v1HexSignatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }

  const timestampSec = Number(timestampStr);
  if (!Number.isSafeInteger(timestampSec) || Math.abs(nowEpochSec - timestampSec) > toleranceSec) {
    return { valid: false, reason: "Stripe webhook timestamp outside replay tolerance" };
  }

  const signedPayload = Buffer.concat([Buffer.from(`${timestampStr}.`, "utf8"), rawBytes]);
  const expectedDigest = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload)
    .digest();

  const matched = v1HexSignatures.some((hex) => {
    if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
    const providedDigest = Buffer.from(hex, "hex");
    return (
      providedDigest.length === expectedDigest.length &&
      crypto.timingSafeEqual(providedDigest, expectedDigest)
    );
  });

  return matched
    ? { valid: true, timestampSec }
    : { valid: false, reason: "Stripe signature mismatch" };
}
