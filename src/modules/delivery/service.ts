import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import {
  deliveryAssignments,
  deliveryLocations,
  orderStatusEvents,
  orders,
  payments,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import type { OrderStatus } from "@/modules/orders/service";
import { emitRealtimeEvent } from "@/modules/realtime/emitter";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { ConflictError, ForbiddenError, NotFoundError } from "@/server/errors";

export interface DeliveryPartnerAssignmentDTO {
  assignmentId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentMethod: string;
  paymentStatus: string;
  assignmentStatus: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: {
    line1: string;
    line2?: string;
    city: string;
    state?: string;
    postalCode: string;
    landmark?: string;
  } | null;
  totalMinor: number;
  codExpectedMinor: number;
  codCollectedMinor: number;
  codCollectedAtIso: string | null;
  assignedAtIso: string;
  pickedUpAtIso: string | null;
  deliveredAtIso: string | null;
  latestLocation: {
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
    recordedAtIso: string;
  } | null;
}

export async function listPartnerAssignedDeliveries(
  restaurantId: string,
  partnerMemberId: string,
  role: Role
): Promise<DeliveryPartnerAssignmentDTO[]> {
  requirePermission(role, "delivery:partner_workspace");

  return withTenantTransaction(restaurantId, async (tx) => {
    const assigns = await tx
      .select()
      .from(deliveryAssignments)
      .where(
        and(
          eq(deliveryAssignments.restaurantId, restaurantId),
          eq(deliveryAssignments.partnerMemberId, partnerMemberId)
        )
      )
      .orderBy(desc(deliveryAssignments.assignedAt))
      .limit(50);

    if (assigns.length === 0) return [];
    const orderIds = assigns.map((a) => a.orderId);

    const ordRows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), inArray(orders.id, orderIds)));
    const ordMap = new Map(ordRows.map((o) => [o.id, o]));

    const locs = await tx
      .select()
      .from(deliveryLocations)
      .where(
        and(
          eq(deliveryLocations.restaurantId, restaurantId),
          inArray(deliveryLocations.orderId, orderIds)
        )
      )
      .orderBy(desc(deliveryLocations.recordedAt));
    const latestLocByOrder = new Map<string, (typeof locs)[number]>();
    for (const loc of locs) {
      if (!latestLocByOrder.has(loc.orderId)) latestLocByOrder.set(loc.orderId, loc);
    }

    return assigns.flatMap((a): DeliveryPartnerAssignmentDTO[] => {
      const o = ordMap.get(a.orderId);
      if (!o) return [];
      const loc = latestLocByOrder.get(a.orderId);
      return [
        {
          assignmentId: a.id,
          orderId: o.id,
          orderNumber: o.orderNumber,
          orderStatus: o.status as OrderStatus,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          assignmentStatus: a.status,
          customerName: o.customerNameSnapshot,
          customerPhone: o.customerPhoneSnapshot,
          deliveryAddress: (o.deliveryAddressSnapshot as DeliveryPartnerAssignmentDTO["deliveryAddress"]) ?? null,
          totalMinor: o.totalMinor,
          codExpectedMinor: a.codExpectedMinor,
          codCollectedMinor: a.codCollectedMinor,
          codCollectedAtIso: a.codCollectedAt?.toISOString() ?? null,
          assignedAtIso: a.assignedAt.toISOString(),
          pickedUpAtIso: a.pickedUpAt?.toISOString() ?? null,
          deliveredAtIso: a.deliveredAt?.toISOString() ?? null,
          latestLocation: loc
            ? {
                latitude: Number(loc.latitude),
                longitude: Number(loc.longitude),
                accuracyMeters: loc.accuracyMeters,
                recordedAtIso: loc.recordedAt.toISOString(),
              }
            : null,
        },
      ];
    });
  });
}

export const partnerActionSchema = z.object({
  status: z.enum(["picked_up", "on_the_way", "arriving_soon", "delivered"]),
  collectCod: z.boolean().optional(),
  note: z.string().trim().max(300).optional(),
});

export async function updatePartnerDeliveryProgress(
  restaurantId: string,
  assignmentId: string,
  rawInput: unknown,
  actor: { userId: string; memberId: string; role: Role }
) {
  requirePermission(actor.role, "delivery:partner_workspace");
  const input = partnerActionSchema.parse(rawInput);

  const updated = await withTenantTransaction(restaurantId, async (tx) => {
    const [assign] = await tx
      .select()
      .from(deliveryAssignments)
      .where(
        and(
          eq(deliveryAssignments.restaurantId, restaurantId),
          eq(deliveryAssignments.id, assignmentId)
        )
      )
      .limit(1);

    if (!assign) throw new NotFoundError("Delivery assignment not found");
    if (
      actor.role === "delivery_partner" &&
      assign.partnerMemberId !== actor.memberId
    ) {
      throw new ForbiddenError("You can only update deliveries assigned to you");
    }

    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, assign.orderId)))
      .limit(1);
    if (!orderRow) throw new NotFoundError("Order not found");
    if (orderRow.status === "cancelled") {
      throw new ConflictError("Cannot update delivery on a cancelled order");
    }

    const now = new Date();
    const collectedCod =
      input.collectCod && orderRow.paymentMethod === "cash_on_delivery"
        ? assign.codExpectedMinor || orderRow.totalMinor
        : assign.codCollectedMinor;

    await tx
      .update(deliveryAssignments)
      .set({
        status: input.status,
        pickedUpAt: input.status === "picked_up" ? assign.pickedUpAt ?? now : assign.pickedUpAt,
        onTheWayAt: input.status === "on_the_way" ? assign.onTheWayAt ?? now : assign.onTheWayAt,
        arrivingSoonAt:
          input.status === "arriving_soon" ? assign.arrivingSoonAt ?? now : assign.arrivingSoonAt,
        deliveredAt: input.status === "delivered" ? now : assign.deliveredAt,
        codCollectedMinor: collectedCod,
        codCollectedAt: input.collectCod ? now : assign.codCollectedAt,
        notes: input.note ?? assign.notes,
        updatedAt: now,
      })
      .where(and(eq(deliveryAssignments.restaurantId, restaurantId), eq(deliveryAssignments.id, assign.id)));

    const nextOrderStatus =
      input.status === "delivered"
        ? "completed"
        : input.status === "picked_up" ||
            input.status === "on_the_way" ||
            input.status === "arriving_soon"
          ? "out_for_delivery"
          : orderRow.status;

    const nextPaymentStatus =
      input.collectCod && orderRow.paymentMethod === "cash_on_delivery"
        ? "paid"
        : orderRow.paymentStatus;

    await tx
      .update(orders)
      .set({
        status: nextOrderStatus,
        deliveryStatus: input.status === "on_the_way" ? "in_transit" : input.status,
        paymentStatus: nextPaymentStatus,
        dispatchedAt:
          nextOrderStatus === "out_for_delivery" ? orderRow.dispatchedAt ?? now : orderRow.dispatchedAt,
        deliveredAt: input.status === "delivered" ? now : orderRow.deliveredAt,
        completedAt: input.status === "delivered" ? now : orderRow.completedAt,
        updatedAt: now,
      })
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, orderRow.id)));

    if (input.collectCod && orderRow.paymentMethod === "cash_on_delivery") {
      await tx
        .update(payments)
        .set({
          status: "paid",
          recordedByUserId: actor.userId,
          updatedAt: now,
        })
        .where(and(eq(payments.restaurantId, restaurantId), eq(payments.orderId, orderRow.id)));
    }

    if (nextOrderStatus !== orderRow.status) {
      await tx.insert(orderStatusEvents).values({
        restaurantId,
        orderId: orderRow.id,
        fromStatus: orderRow.status,
        toStatus: nextOrderStatus,
        actorUserId: actor.userId,
        actorRole: actor.role,
        note: input.note ?? `Delivery status: ${input.status.replaceAll("_", " ")}`,
      });
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "delivery.partner_updated",
      resourceType: "delivery_assignment",
      resourceId: assign.id,
      metadata: {
        orderNumber: orderRow.orderNumber,
        status: input.status,
        collectCod: Boolean(input.collectCod),
      },
    });

    return {
      orderNumber: orderRow.orderNumber,
      assignmentStatus: input.status,
      orderStatus: nextOrderStatus,
      paymentStatus: nextPaymentStatus,
      partnerMemberId: assign.partnerMemberId,
    };
  });

  emitRealtimeEvent({
    restaurantId,
    rooms: [
      `restaurant:${restaurantId}:admin`,
      `order:${updated.orderNumber}`,
      `delivery_partner:${updated.partnerMemberId}`,
    ],
    event: "delivery:status_changed",
    data: updated,
  });

  return updated;
}

export const locationPingSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  accuracyMeters: z.coerce.number().int().min(0).max(50000).optional(),
  headingDeg: z.coerce.number().int().min(0).max(360).optional(),
  speedKmh: z.coerce.number().min(0).max(250).optional(),
});

export async function recordPartnerLocationPing(
  restaurantId: string,
  assignmentId: string,
  rawInput: unknown,
  actor: { userId: string; memberId: string; role: Role }
) {
  requirePermission(actor.role, "delivery:partner_workspace");
  const input = locationPingSchema.parse(rawInput);

  const saved = await withTenantTransaction(restaurantId, async (tx) => {
    const [assign] = await tx
      .select()
      .from(deliveryAssignments)
      .where(
        and(
          eq(deliveryAssignments.restaurantId, restaurantId),
          eq(deliveryAssignments.id, assignmentId)
        )
      )
      .limit(1);

    if (!assign) throw new NotFoundError("Delivery assignment not found");
    if (
      actor.role === "delivery_partner" &&
      assign.partnerMemberId !== actor.memberId
    ) {
      throw new ForbiddenError("Cannot share location for another partner's delivery");
    }

    const [orderRow] = await tx
      .select({ orderNumber: orders.orderNumber })
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, assign.orderId)))
      .limit(1);
    if (!orderRow) throw new NotFoundError("Order not found");

    const [loc] = await tx
      .insert(deliveryLocations)
      .values({
        restaurantId,
        assignmentId: assign.id,
        orderId: assign.orderId,
        partnerMemberId: assign.partnerMemberId,
        latitude: input.latitude.toFixed(6),
        longitude: input.longitude.toFixed(6),
        accuracyMeters: input.accuracyMeters ?? null,
        headingDeg: input.headingDeg ?? null,
        speedKmh: input.speedKmh !== undefined ? input.speedKmh.toFixed(1) : null,
      })
      .returning();

    return {
      orderNumber: orderRow.orderNumber,
      latitude: Number(loc!.latitude),
      longitude: Number(loc!.longitude),
      accuracyMeters: loc!.accuracyMeters,
      recordedAtIso: loc!.recordedAt.toISOString(),
    };
  });

  emitRealtimeEvent({
    restaurantId,
    rooms: [`order:${saved.orderNumber}`, `restaurant:${restaurantId}:admin`],
    event: "delivery:location_updated",
    data: saved,
  });

  return saved;
}
