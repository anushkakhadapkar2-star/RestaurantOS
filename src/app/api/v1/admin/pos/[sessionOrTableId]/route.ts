import { NextResponse } from "next/server";
import { z } from "zod";
import { withAdminSession } from "@/modules/auth/session";
import { getPosSessionBill } from "@/modules/pos/service";

export async function GET(
  req: Request,
  context: { params: Promise<{ sessionOrTableId: string }> }
) {
  return withAdminSession(
    req,
    "tables:pos_collect",
    "GET /api/v1/admin/pos/[sessionOrTableId]",
    async (staff) => {
      const { sessionOrTableId } = await context.params;
      const id = z.string().uuid().parse(sessionOrTableId);
      const bill = await getPosSessionBill(staff.tenant.restaurantId, id, staff.role);
      return NextResponse.json(bill);
    }
  );
}
