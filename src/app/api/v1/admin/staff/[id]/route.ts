import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { updateAdminStaffMember } from "@/modules/staff/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("staff:invite_manage", req.headers);
    const { id } = await context.params;
    const memberId = z.string().uuid().parse(id);
    const body = await req.json();
    const member = await updateAdminStaffMember(
      staff.tenant.restaurantId,
      memberId,
      body,
      { userId: staff.user.id, role: staff.role }
    );
    return NextResponse.json({ member });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/staff/[id]" });
  }
}
