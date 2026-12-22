import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import {
  markOrderPaidManually,
  transitionAdminOrderStatus,
  updateAdminOrderDelivery,
  type OrderStatus,
} from "@/modules/orders/service";
import { ValidationError } from "@/server/errors";

const patchOrderSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("status"),
    status: z.enum([
      "confirmed",
      "preparing",
      "ready",
      "served",
      "out_for_delivery",
      "completed",
      "cancelled",
    ]),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("delivery"),
    assignedStaffId: z.string().uuid().nullable().optional(),
    deliveryStatus: z
      .enum([
        "unassigned",
        "assigned",
        "picked_up",
        "on_the_way",
        "in_transit",
        "arriving_soon",
        "delivered",
      ])
      .optional(),
    note: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("collect_payment"),
  }),
]);

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("order:read_tenant_all", req.headers);
    const { id } = await context.params;
    const orderId = z.string().uuid().parse(id);
    const body = patchOrderSchema.parse(await req.json());

    if (body.action === "status") {
      const order = await transitionAdminOrderStatus(
        staff.tenant.restaurantId,
        orderId,
        body.status as OrderStatus,
        { userId: staff.user.id, role: staff.role },
        body.note
      );
      return NextResponse.json({ order });
    }

    if (body.action === "delivery") {
      const order = await updateAdminOrderDelivery(
        staff.tenant.restaurantId,
        orderId,
        {
          assignedStaffId: body.assignedStaffId,
          deliveryStatus: body.deliveryStatus,
          note: body.note,
        },
        { userId: staff.user.id, role: staff.role }
      );
      return NextResponse.json({ order });
    }

    if (body.action === "collect_payment") {
      const order = await markOrderPaidManually(
        staff.tenant.restaurantId,
        orderId,
        { userId: staff.user.id, role: staff.role }
      );
      return NextResponse.json({ order });
    }

    throw new ValidationError("Unsupported order action");
  } catch (err) {
    return apiErrorResponse(err, { route: "PATCH /api/v1/admin/orders/[id]" });
  }
}
