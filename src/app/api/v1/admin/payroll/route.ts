import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { generatePayrollRecord, listOrPreviewPayroll } from "@/modules/payroll/service";

export async function GET(req: Request) {
  return withAdminSession(req, "payroll:read", "GET /api/v1/admin/payroll", async (staff) => {
    const url = new URL(req.url);
    const now = new Date();
    const year = Number(url.searchParams.get("year") || now.getFullYear());
    const month = Number(url.searchParams.get("month") || now.getMonth() + 1);
    const records = await listOrPreviewPayroll(staff.tenant.restaurantId, year, month, staff.role);
    return NextResponse.json({ year, month, records });
  });
}

export async function POST(req: Request) {
  return withAdminSession(req, "payroll:write", "POST /api/v1/admin/payroll", async (staff) => {
    const record = await generatePayrollRecord(staff.tenant.restaurantId, await req.json(), {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ record }, { status: 201 });
  });
}
