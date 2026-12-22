import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { listCustomerPaymentHistory } from "@/modules/payments/service";
import { UnauthorizedError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers, "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const payments = await listCustomerPaymentHistory(ctx.tenant.restaurantId, ctx.user.id);
    return NextResponse.json({ payments });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/account/payments" });
  }
}
