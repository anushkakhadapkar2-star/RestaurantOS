import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { cancelOrderByCustomer } from "@/modules/orders/service";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> }
) {
  try {
    const { orderNumber } = await context.params;
    const ctx = await getAuthContext(req.headers);
    const cookieStore = await cookies();
    const cleanNum = decodeURIComponent(orderNumber).trim().toUpperCase();
    const body = (await req.json().catch(() => ({}))) as {
      reason?: string;
      token?: string;
      phone?: string;
    };

    const trackingToken =
      body.token ||
      req.headers.get("x-tracking-token") ||
      cookieStore.get(`ros_track_${cleanNum}`)?.value ||
      null;

    const order = await cancelOrderByCustomer(
      ctx.tenant.restaurantId,
      cleanNum,
      body.reason,
      { userId: ctx.user?.id ?? null, role: ctx.effectiveRole },
      { trackingToken, phone: body.phone ?? null }
    );
    return NextResponse.json({ order });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/orders/[orderNumber]/cancel" });
  }
}
