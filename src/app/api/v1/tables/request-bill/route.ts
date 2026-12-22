import { NextResponse } from "next/server";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { requestFinalBillForTable } from "@/modules/tables/service";

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers, "customer");
    const body = await req.json();
    const session = await requestFinalBillForTable(ctx.tenant.restaurantId, body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
    });
    return NextResponse.json({ session });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/tables/request-bill" });
  }
}
