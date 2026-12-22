import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { collectPosPayment } from "@/modules/pos/service";

export async function POST(req: Request) {
  return withAdminSession(
    req,
    "tables:pos_collect",
    "POST /api/v1/admin/pos/collect",
    async (staff) => {
      const payment = await collectPosPayment(staff.tenant.restaurantId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json(payment, { status: payment.idempotentReplay ? 200 : 201 });
    }
  );
}
