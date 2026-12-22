import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { getMonthlyAttendanceOverview, markStaffAttendance } from "@/modules/attendance/service";

export async function GET(req: Request) {
  return withAdminSession(
    req,
    "attendance:read",
    "GET /api/v1/admin/attendance",
    async (staff) => {
      const url = new URL(req.url);
      const now = new Date();
      const year = Number(url.searchParams.get("year") || now.getFullYear());
      const month = Number(url.searchParams.get("month") || now.getMonth() + 1);
      const data = await getMonthlyAttendanceOverview(
        staff.tenant.restaurantId,
        year,
        month,
        staff.role
      );
      return NextResponse.json(data);
    }
  );
}

export async function POST(req: Request) {
  return withAdminSession(
    req,
    "attendance:write",
    "POST /api/v1/admin/attendance",
    async (staff) => {
      const record = await markStaffAttendance(staff.tenant.restaurantId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ record }, { status: 201 });
    }
  );
}
