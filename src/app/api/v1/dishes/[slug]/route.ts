import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/modules/auth/session";
import { getPublicDishBySlug } from "@/modules/catalog/service";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const result = await getPublicDishBySlug(slug, req.headers.get("host"));
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/dishes/[slug]" });
  }
}
