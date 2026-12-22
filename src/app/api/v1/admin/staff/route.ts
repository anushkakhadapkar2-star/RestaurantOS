import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { createAdminStaffMember, listAdminStaff } from "@/modules/staff/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const url = new URL(req.url);
    const mode = url.searchParams.get("mode") ?? "full";
    if (mode === "dispatch") {
      const staff = await requireStaffSession("order:fulfill_handoff", req.headers);
      const all = await listAdminStaff(staff.tenant.restaurantId, false);
      return NextResponse.json({
        staff: all.map((m) => ({
          id: m.id,
          name: m.name,
          role: m.role,
          isActive: m.isActive,
        })),
      });
    }
    const staff = await requireStaffSession("staff:read", req.headers);
    const members = await listAdminStaff(staff.tenant.restaurantId, true);
    return NextResponse.json({ staff: members });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/staff" });
  }
}

export async function POST(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("staff:invite_manage", req.headers);
    const body = await req.json();
    const member = await createAdminStaffMember(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/admin/staff" });
  }
}
