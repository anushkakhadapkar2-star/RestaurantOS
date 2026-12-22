import { NextResponse } from "next/server";
import { z } from "zod";
import { withAdminSession } from "@/modules/auth/session";
import { updateDiningTable } from "@/modules/tables/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withAdminSession(
    req,
    "tables:write_rotate_qr",
    "PATCH /api/v1/admin/tables/[id]",
    async (staff) => {
      const { id } = await context.params;
      const tableId = z.string().uuid().parse(id);
      const table = await updateDiningTable(staff.tenant.restaurantId, tableId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ table });
    }
  );
}
