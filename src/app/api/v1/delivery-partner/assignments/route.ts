import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { listPartnerAssignedDeliveries } from "@/modules/delivery/service";

export async function GET(req: Request) {
  return withAdminSession(
    req,
    "delivery:partner_workspace",
    "GET /api/v1/delivery-partner/assignments",
    async (staff) => {
      const assignments = await listPartnerAssignedDeliveries(
        staff.tenant.restaurantId,
        staff.memberId,
        staff.role
      );
      return NextResponse.json({ assignments });
    }
  );
}
