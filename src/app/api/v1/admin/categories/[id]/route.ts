import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { deleteAdminCategory, updateAdminCategory } from "@/modules/catalog/service";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("menu:write", req.headers);
    const { id } = await context.params;
    const categoryId = z.string().uuid().parse(id);
    const body = await req.json();
    const category = await updateAdminCategory(
      staff.tenant.restaurantId,
      categoryId,
      body,
      { userId: staff.user.id, role: staff.role }
    );
    return NextResponse.json({ category });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/categories/[id]" });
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
    const categoryId = z.string().uuid().parse(id);
    const reassignParam = new URL(req.url).searchParams.get("reassignToCategoryId");
    const reassignToCategoryId = reassignParam
      ? z.string().uuid().parse(reassignParam)
      : null;

    const category = await deleteAdminCategory(
      staff.tenant.restaurantId,
      categoryId,
      { userId: staff.user.id, role: staff.role },
      { reassignToCategoryId }
    );
    return NextResponse.json({ category });
  } catch (err) {
    return apiErrorResponse(err, { route: "DELETE /api/v1/admin/categories/[id]" });
  }
}
