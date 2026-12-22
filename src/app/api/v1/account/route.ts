import { NextResponse } from "next/server";
import { getCustomerAccount, updateCustomerProfile } from "@/modules/account/service";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { UnauthorizedError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    if (!ctx.user) throw new UnauthorizedError("Please sign in to view your account");
    const account = await getCustomerAccount(ctx.tenant.restaurantId, ctx.user.id);
    return NextResponse.json(account);
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/account" });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    if (!ctx.user) throw new UnauthorizedError("Please sign in to update your profile");
    const body = await req.json();
    const user = await updateCustomerProfile(ctx.tenant.restaurantId, ctx.user.id, body);
    return NextResponse.json({ user });
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/account" });
  }
}
