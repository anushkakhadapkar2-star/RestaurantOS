import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { getOrderTrackingDetail } from "@/modules/orders/service";

export async function GET(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> }
) {
  try {
    const { orderNumber } = await context.params;
    const ctx = await getAuthContext(req.headers);
    const url = new URL(req.url);
    const cookieStore = await cookies();
    const cleanNum = decodeURIComponent(orderNumber).trim().toUpperCase();
    const trackingToken =
      url.searchParams.get("token") ||
      req.headers.get("x-tracking-token") ||
      cookieStore.get(`ros_track_${cleanNum}`)?.value ||
      null;
    const phone = url.searchParams.get("phone");

    const order = await getOrderTrackingDetail(
      ctx.tenant.restaurantId,
      cleanNum,
      { userId: ctx.user?.id ?? null, isStaff: Boolean(ctx.staffMember?.isActive) },
      { trackingToken, phone }
    );
    return NextResponse.json({ order });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/orders/[orderNumber]" });
  }
}
