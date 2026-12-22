import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { adjustDishStock, listInventorySnapshot } from "@/modules/inventory/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("inventory:read", req.headers);
    const data = await listInventorySnapshot(staff.tenant.restaurantId);
    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/inventory" });
  }
}

export async function PATCH(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("inventory:adjust_stock", req.headers);
    const body = await req.json();
    const updated = await adjustDishStock(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ inventory: updated });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/inventory" });
  }
}
