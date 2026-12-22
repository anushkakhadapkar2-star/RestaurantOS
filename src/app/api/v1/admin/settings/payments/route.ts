import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import {
  getAdminPaymentGatewayConfig,
  upsertAdminRazorpayConfig,
} from "@/modules/payments/service";
import { invalidateTenantCache } from "@/modules/tenancy/tenant-context";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("settings:read", req.headers);
    const gateway = await getAdminPaymentGatewayConfig(staff.tenant.restaurantId);
    return NextResponse.json({ gateway });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/settings/payments" });
  }
}

export async function PUT(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("settings:write_general", req.headers);
    const body = await req.json();
    const gateway = await upsertAdminRazorpayConfig(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    invalidateTenantCache();
    return NextResponse.json({ gateway });
  } catch (err) {
    return apiErrorResponse(err, { route: "PUT /api/v1/admin/settings/payments" });
  }
}
