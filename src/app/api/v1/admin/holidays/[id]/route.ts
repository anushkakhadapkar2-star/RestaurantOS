import { NextResponse } from "next/server";
import { z } from "zod";
import { withAdminSession } from "@/modules/auth/session";
import { deleteRestaurantHoliday } from "@/modules/attendance/service";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withAdminSession(
    req,
    "holidays:manage",
    "DELETE /api/v1/admin/holidays/[id]",
    async (staff) => {
      const { id } = await context.params;
      const holidayId = z.string().uuid().parse(id);
      const holiday = await deleteRestaurantHoliday(staff.tenant.restaurantId, holidayId, {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ holiday });
    }
  );
}
