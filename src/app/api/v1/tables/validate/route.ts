import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/modules/auth/session";
import { validateTableForDineIn } from "@/modules/tables/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";

export async function POST(req: Request) {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.get("host") });
    const body = await req.json();
    const result = await validateTableForDineIn(tenant.restaurantId, body);
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/tables/validate" });
  }
}
