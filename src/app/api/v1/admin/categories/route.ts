import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { createAdminCategory, getPublicStorefrontData } from "@/modules/catalog/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await requireStaffSession("menu:read_hidden", req.headers);
    const data = await getPublicStorefrontData(req.headers.get("host"), true);
    return NextResponse.json({ categories: data.categories });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/categories" });
  }
}

export async function POST(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("menu:write", req.headers);
    const body = await req.json();
    const category = await createAdminCategory(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/admin/categories" });
  }
}
