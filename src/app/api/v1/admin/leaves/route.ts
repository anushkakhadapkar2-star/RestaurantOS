import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { createOrUpdateLeaveRecord } from "@/modules/attendance/service";

export async function POST(req: Request) {
  return withAdminSession(
    req,
    "holidays:manage",
    "POST /api/v1/admin/leaves",
    async (staff) => {
      const leave = await createOrUpdateLeaveRecord(staff.tenant.restaurantId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ leave }, { status: 201 });
    }
  );
}
