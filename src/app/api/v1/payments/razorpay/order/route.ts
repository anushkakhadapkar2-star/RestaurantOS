import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/modules/auth/session";
import { createRazorpayOrderForCustomerOrder } from "@/modules/payments/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";

export async function POST(req: Request) {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.get("host") });
    const { orderNumber } = z.object({ orderNumber: z.string().min(2) }).parse(await req.json());
    const result = await createRazorpayOrderForCustomerOrder(tenant.restaurantId, orderNumber);
    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/payments/razorpay/order" });
  }
}
