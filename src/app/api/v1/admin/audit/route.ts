import { NextResponse } from "next/server";
import { listAdminAuditLogs } from "@/modules/analytics/service";
import { withAdminSession } from "@/modules/auth/session";

export async function GET(req: Request) {
  return withAdminSession(req, "audit:read", "GET /api/v1/admin/audit", async (staff) => {
    const logs = await listAdminAuditLogs(staff.tenant.restaurantId);
    return NextResponse.json({ logs });
  });
}
