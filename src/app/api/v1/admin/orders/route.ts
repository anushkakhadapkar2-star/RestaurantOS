import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { listAdminOrders } from "@/modules/orders/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("order:read_tenant_all", req.headers);
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const orderType = url.searchParams.get("orderType");
    const search = url.searchParams.get("search");
    const orders = await listAdminOrders(staff.tenant.restaurantId, {
      status,
      orderType,
      search,
    });
    return NextResponse.json({ orders });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/orders" });
  }
}
