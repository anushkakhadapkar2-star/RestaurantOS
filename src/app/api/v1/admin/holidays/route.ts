import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { createRestaurantHoliday } from "@/modules/attendance/service";

export async function POST(req: Request) {
  return withAdminSession(
    req,
    "holidays:manage",
    "POST /api/v1/admin/holidays",
    async (staff) => {
      const holiday = await createRestaurantHoliday(staff.tenant.restaurantId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ holiday }, { status: 201 });
    }
  );
}
