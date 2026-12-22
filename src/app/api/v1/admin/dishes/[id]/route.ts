import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { deleteAdminDish, updateAdminDish } from "@/modules/catalog/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const { id } = await context.params;
    const dishId = z.string().uuid().parse(id);
    const body = await req.json();

    const keys = Object.keys(body as Record<string, unknown>);
    const onlyAvailabilityToggle =
      keys.length === 1 && keys[0] === "isAvailable";

    const staff = await requireStaffSession(
      onlyAvailabilityToggle ? "inventory:toggle_availability" : "menu:write",
      req.headers
    );

    const dish = await updateAdminDish(staff.tenant.restaurantId, dishId, body, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ dish });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/dishes/[id]" });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("menu:write", req.headers);
    const { id } = await context.params;
    const dishId = z.string().uuid().parse(id);
    const deleted = await deleteAdminDish(staff.tenant.restaurantId, dishId, {
      userId: staff.user.id,
      role: staff.role,
    });
    return NextResponse.json({ deleted });
  } catch (err) {
    return apiErrorResponse(err, { route: "DELETE /api/v1/admin/dishes/[id]" });
  }
}
