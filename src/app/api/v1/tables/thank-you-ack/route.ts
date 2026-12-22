import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/modules/auth/session";
import { acknowledgeThankYouPopup } from "@/modules/tables/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";

export async function POST(req: Request) {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.get("host") });
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(await req.json());
    const session = await acknowledgeThankYouPopup(tenant.restaurantId, sessionId);
    return NextResponse.json({ session });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/tables/thank-you-ack" });
  }
}
