import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, getAuthContext } from "@/modules/auth/session";
import { validateCouponPublic } from "@/modules/coupons/service";

const validateSchema = z.object({
  code: z.string().trim().min(1, "Coupon code is required").max(40),
  subtotalMinor: z.coerce.number().int().min(0),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        dishId: z.string().uuid(),
        categoryId: z.string().uuid().optional().nullable(),
        lineTotalMinor: z.coerce.number().int().min(0),
      })
    )
    .optional(),
});

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req.headers);
    const body = validateSchema.parse(await req.json());
    const result = await validateCouponPublic(ctx.tenant.restaurantId, {
      code: body.code,
      subtotalMinor: body.subtotalMinor,
      userId: ctx.user?.id ?? null,
      customerEmail: body.customerEmail || ctx.user?.email || null,
      items: body.items,
    });
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/coupons/validate" });
  }
}
