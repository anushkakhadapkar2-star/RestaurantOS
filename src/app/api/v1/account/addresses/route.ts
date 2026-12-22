import { NextResponse } from "next/server";
import { z } from "zod";
import { addCustomerAddress, deleteCustomerAddress } from "@/modules/account/service";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { UnauthorizedError } from "@/server/errors";

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    if (!ctx.user) throw new UnauthorizedError("Please sign in to save delivery addresses");
    const body = await req.json();
    const address = await addCustomerAddress(ctx.tenant.restaurantId, ctx.user.id, body);
    return NextResponse.json({ address }, { status: 201 });
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/account/addresses" });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    if (!ctx.user) throw new UnauthorizedError("Please sign in to manage delivery addresses");
    const url = new URL(req.url);
    const id = z.string().uuid().parse(url.searchParams.get("id"));
    const deleted = await deleteCustomerAddress(ctx.tenant.restaurantId, ctx.user.id, id);
    return NextResponse.json({ deleted });
  } catch (err) {
    return apiErrorResponse(err, { route: "DELETE /api/v1/account/addresses" });
  }
}
