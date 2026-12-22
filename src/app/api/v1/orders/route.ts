import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import {
  getOrderTrackingDetail,
  listCustomerOrders,
  placeOrder,
} from "@/modules/orders/service";
import { UnauthorizedError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    const url = new URL(req.url);
    const orderNumber = url.searchParams.get("orderNumber");
    const phone = url.searchParams.get("phone");
    const token = url.searchParams.get("token") ?? req.headers.get("x-tracking-token");

    if (orderNumber) {
      const order = await getOrderTrackingDetail(
        ctx.tenant.restaurantId,
        orderNumber,
        { userId: ctx.user?.id ?? null, isStaff: Boolean(ctx.staffMember?.isActive) },
        { trackingToken: token, phone }
      );
      return NextResponse.json({ orders: [order] });
    }

    if (!ctx.user) {
      throw new UnauthorizedError("Sign in to view your order history, or look up an order by order number and phone");
    }

    const orders = await listCustomerOrders(ctx.tenant.restaurantId, ctx.user.id);
    return NextResponse.json({ orders });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/orders" });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    const body = await req.json();
    const idempotencyKey = req.headers.get("idempotency-key");
    const result = await placeOrder(ctx.tenant.restaurantId, body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
      headerIdempotencyKey: idempotencyKey,
    });

    const response = NextResponse.json(result, {
      status: result.idempotentReplay ? 200 : 201,
    });
    if (result.trackingToken) {
      response.cookies.set(
        `ros_track_${result.order.orderNumber}`,
        result.trackingToken,
        {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 7,
        }
      );
    }
    return response;
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/orders" });
  }
}
