import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { listPosTablesSummary } from "@/modules/pos/service";

export async function GET(req: Request) {
  return withAdminSession(req, "tables:pos_collect", "GET /api/v1/admin/pos", async (staff) => {
    const tables = await listPosTablesSummary(staff.tenant.restaurantId, staff.role);
    return NextResponse.json({ tables });
  });
}
