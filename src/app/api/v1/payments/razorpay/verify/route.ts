import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { verifyRazorpayCustomerPayment } from "@/modules/payments/service";

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers, "customer");
    const body = await req.json();
    const order = await verifyRazorpayCustomerPayment(ctx.tenant.restaurantId, body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
    });
    return NextResponse.json({ order, verified: true });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/payments/razorpay/verify" });
  }
}
