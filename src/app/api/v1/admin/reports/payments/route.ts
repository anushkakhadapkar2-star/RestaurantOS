import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { listAdminPaymentReports } from "@/modules/payments/service";

export async function GET(req: Request) {
  return withAdminSession(
    req,
    "reports:financial",
    "GET /api/v1/admin/reports/payments",
    async (staff) => {
      const payments = await listAdminPaymentReports(staff.tenant.restaurantId);
      return NextResponse.json({ payments });
    }
  );
}
