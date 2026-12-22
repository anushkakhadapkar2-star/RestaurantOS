import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";
import { updateRestaurantSettings } from "@/modules/settings/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await requireStaffSession("settings:read", req.headers);
    const data = await getPublicStorefrontData(req.headers.get("host"), true);
    return NextResponse.json({
      restaurant: data.restaurant,
      settings: data.settings,
      operatingHours: data.operatingHours,
      tables: data.tables,
    });
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/settings" });
  }
}

export async function PATCH(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const onlyHours =
      Object.keys(body).length === 1 && Object.keys(body)[0] === "operatingHours";
    const staff = await requireStaffSession(
      onlyHours ? "settings:write_hours" : "settings:write_general",
      req.headers
    );
    const updated = await updateRestaurantSettings(staff.tenant.restaurantId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json(updated);
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/settings" });
  }
}
