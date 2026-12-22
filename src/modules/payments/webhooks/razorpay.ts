import crypto from "node:crypto";

export interface RazorpayVerificationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies a Razorpay `X-Razorpay-Signature` header against exact untouched wire bytes.
 * Razorpay's signature header contains no timestamp prefix and retries for up to 24h,
 * so replay/duplicate defense relies on HMAC verification + `X-Razorpay-Event-Id` idempotency.
 */
export function verifyRazorpayWebhookSignature(
  rawBytes: Buffer,
  signatureHeader: string | null | undefined,
  webhookSecret: string
): RazorpayVerificationResult {
  if (!signatureHeader || !webhookSecret || rawBytes.byteLength === 0) {
    return { valid: false, reason: "Missing Razorpay signature, secret, or payload" };
  }

  const cleanSig = signatureHeader.trim();
  if (!/^[0-9a-f]{64}$/i.test(cleanSig)) {
    return { valid: false, reason: "Malformed X-Razorpay-Signature hex format" };
  }

  const expectedDigest = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBytes)
    .digest();
  const providedDigest = Buffer.from(cleanSig, "hex");

  const valid =
    providedDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(providedDigest, expectedDigest);

  return valid ? { valid: true } : { valid: false, reason: "Razorpay signature mismatch" };
}
