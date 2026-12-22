import { NextResponse } from "next/server";
import { z } from "zod";
import { withAdminSession } from "@/modules/auth/session";
import { recordPartnerLocationPing } from "@/modules/delivery/service";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withAdminSession(
    req,
    "delivery:partner_workspace",
    "POST /api/v1/delivery-partner/assignments/[id]/location",
    async (staff) => {
      const { id } = await context.params;
      const assignmentId = z.string().uuid().parse(id);
      const location = await recordPartnerLocationPing(
        staff.tenant.restaurantId,
        assignmentId,
        await req.json(),
        { userId: staff.user.id, memberId: staff.memberId, role: staff.role }
      );
      return NextResponse.json({ location }, { status: 201 });
    }
  );
}
