import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export async function GET(req: Request) {
  try {
    const data = await getPublicStorefrontData(req.headers.get("host"), false);
    return NextResponse.json(data);
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/storefront" });
  }
}
