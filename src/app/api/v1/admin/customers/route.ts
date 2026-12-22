import { NextResponse } from "next/server";
import { listAdminCustomers } from "@/modules/analytics/service";
import { withAdminSession } from "@/modules/auth/session";

export async function GET(req: Request) {
  return withAdminSession(
    req,
    "customers:read",
    "GET /api/v1/admin/customers",
    async (staff) => {
      const customers = await listAdminCustomers(staff.tenant.restaurantId);
      return NextResponse.json({ customers });
    }
  );
}
