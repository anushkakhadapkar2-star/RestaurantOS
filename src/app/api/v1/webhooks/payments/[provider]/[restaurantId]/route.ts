import { NextResponse } from "next/server";
import { resolvePaymentMasterKey } from "@/modules/payments/service";
import { processPaymentWebhook, type SupportedWebhookProvider } from "@/modules/payments/webhooks/processor";
import { AppError } from "@/server/errors";
import { logger } from "@/server/logger";

export async function POST(
  req: Request,
  context: { params: Promise<{ provider: string; restaurantId: string }> }
) {
  const { provider, restaurantId } = await context.params;
  if (provider !== "stripe" && provider !== "razorpay") {
    return NextResponse.json({ error: "Unsupported payment provider" }, { status: 400 });
  }

  const masterEncryptionKey = resolvePaymentMasterKey();
  if (!masterEncryptionKey) {
    return NextResponse.json(
      { error: "Online payment webhook processing is not enabled" },
      { status: 501 }
    );
  }

  try {
    // Capture exact original wire bytes before any JSON parsing
    const rawBytes = Buffer.from(await req.arrayBuffer());
    const headers: Record<string, string | undefined> = {};
    req.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const result = await processPaymentWebhook({
      provider: provider as SupportedWebhookProvider,
      restaurantId,
      rawBytes,
      headers,
      masterEncryptionKey,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.statusCode });
    }
    logger.error({ err, provider, restaurantId }, "Unexpected payment webhook failure");
    return NextResponse.json({ error: "Internal webhook error" }, { status: 500 });
  }
}
