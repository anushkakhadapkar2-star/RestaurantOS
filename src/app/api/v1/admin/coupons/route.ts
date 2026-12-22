import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { createAdminCoupon, listAdminCoupons } from "@/modules/coupons/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("coupons:read_admin", req.headers);
    const coupons = await listAdminCoupons(staff.tenant.restaurantId);
    return NextResponse.json({ coupons });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/coupons" });
  }
}

export async function POST(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("coupons:write", req.headers);
    const body = await req.json();
    const coupon = await createAdminCoupon(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ coupon }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/admin/coupons" });
  }
}
