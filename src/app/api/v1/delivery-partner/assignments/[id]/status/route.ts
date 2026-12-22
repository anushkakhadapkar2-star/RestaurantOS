import { NextResponse } from "next/server";
import { z } from "zod";
import { withAdminSession } from "@/modules/auth/session";
import { updatePartnerDeliveryProgress } from "@/modules/delivery/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  return withAdminSession(
    req,
    "delivery:partner_workspace",
    "PATCH /api/v1/delivery-partner/assignments/[id]/status",
    async (staff) => {
      const { id } = await context.params;
      const assignmentId = z.string().uuid().parse(id);
      const result = await updatePartnerDeliveryProgress(
        staff.tenant.restaurantId,
        assignmentId,
        await req.json(),
        { userId: staff.user.id, memberId: staff.memberId, role: staff.role }
      );
      return NextResponse.json(result);
    }
  );
}
