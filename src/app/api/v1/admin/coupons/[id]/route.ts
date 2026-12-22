import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { deleteAdminCoupon, updateAdminCoupon } from "@/modules/coupons/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("coupons:write", req.headers);
    const { id } = await context.params;
    const couponId = z.string().uuid().parse(id);
    const body = await req.json();
    const coupon = await updateAdminCoupon(
      staff.tenant.restaurantId,
      couponId,
      body,
      { userId: staff.user.id, role: staff.role }
    );
    return NextResponse.json({ coupon });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/coupons/[id]" });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("coupons:write", req.headers);
    const { id } = await context.params;
    const couponId = z.string().uuid().parse(id);
    const result = await deleteAdminCoupon(staff.tenant.restaurantId, couponId, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, { route: "DELETE /api/v1/admin/coupons/[id]" });
  }
}
