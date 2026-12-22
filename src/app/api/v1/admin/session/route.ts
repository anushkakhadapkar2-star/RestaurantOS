import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const ctx = await getAuthContext(req.headers);
    if (!ctx.user || !ctx.staffMember || !ctx.staffMember.isActive) {
      return NextResponse.json({ authenticated: false, user: null, staff: null }, { status: 200 });
    }
    return NextResponse.json({
      authenticated: true,
      user: ctx.user,
      staff: {
        memberId: ctx.staffMember.id,
        role: ctx.staffMember.role,
      },
      tenant: ctx.tenant,
    });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/session" });
  }
}
