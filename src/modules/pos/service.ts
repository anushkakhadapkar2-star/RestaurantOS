import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import { diningTables, orderItems, orders, payments, tableSessions } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { emitRealtimeEvent } from "@/modules/realtime/emitter";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export interface PosTableCardDTO {
  tableId: string;
  tableNumber: string;
  zone: string;
  statusLabel: "AVAILABLE" | "PAID" | "PAYMENT PENDING" | "PARTIALLY PAID" | "RESERVED";
  rawStatus: string;
  activeSessionId: string | null;
  sessionCode: string | null;
  totalAmountMinor: number;
  paidAmountMinor: number;
  outstandingMinor: number;
  ordersCount: number;
  billRequested: boolean;
}

export interface PosBillDetailDTO {
  session: {
    id: string;
    sessionCode: string;
    tableId: string;
    tableNumber: string;
    status: string;
    guestName: string | null;
    guestPhone: string | null;
    billRequestedAtIso: string | null;
    settledAtIso: string | null;
  };
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    serviceChargeMinor: number;
    totalMinor: number;
    createdAtIso: string;
    items: Array<{
      id: string;
      dishName: string;
      variantName: string | null;
      quantity: number;
      unitBasePriceMinor: number;
      unitModifiersTotalMinor: number;
      lineTotalMinor: number;
    }>;
  }>;
  payments: Array<{
    id: string;
    method: string;
    paymentChannel: string | null;
    amountMinor: number;
    refundedAmountMinor: number;
    status: string;
    receiptNumber: string | null;
    createdAtIso: string;
  }>;
  totals: {
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    serviceChargeMinor: number;
    totalBillMinor: number;
    previouslyPaidMinor: number;
    outstandingMinor: number;
  };
}

export async function listPosTablesSummary(
  restaurantId: string,
  role: Role
): Promise<PosTableCardDTO[]> {
  requirePermission(role, "tables:pos_collect");

  return withTenantTransaction(restaurantId, async (tx) => {
    const tbls = await tx
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.isActive, true)))
      .orderBy(asc(diningTables.tableNumber));

    const openSessions = await tx
      .select()
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.restaurantId, restaurantId),
          inArray(tableSessions.status, ["open", "bill_requested", "partially_paid"])
        )
      )
      .orderBy(desc(tableSessions.createdAt));

    const sessionByTable = new Map<string, typeof tableSessions.$inferSelect>();
    for (const s of openSessions) {
      if (!sessionByTable.has(s.diningTableId)) {
        sessionByTable.set(s.diningTableId, s);
      }
    }

    const sessionIds = Array.from(sessionByTable.values()).map((s) => s.id);
    const countsBySession = new Map<string, number>();
    if (sessionIds.length > 0) {
      const ords = await tx
        .select({ tableSessionId: orders.tableSessionId, status: orders.status })
        .from(orders)
        .where(
          and(eq(orders.restaurantId, restaurantId), inArray(orders.tableSessionId, sessionIds))
        );
      for (const o of ords) {
        if (o.tableSessionId && o.status !== "cancelled") {
          countsBySession.set(o.tableSessionId, (countsBySession.get(o.tableSessionId) ?? 0) + 1);
        }
      }
    }

    return tbls.map((t) => {
      const s = sessionByTable.get(t.id);
      if (!s) {
        return {
          tableId: t.id,
          tableNumber: t.tableNumber,
          zone: t.zone,
          statusLabel: t.status === "reserved" ? "RESERVED" : "AVAILABLE",
          rawStatus: t.status,
          activeSessionId: null,
          sessionCode: null,
          totalAmountMinor: 0,
          paidAmountMinor: 0,
          outstandingMinor: 0,
          ordersCount: 0,
          billRequested: false,
        };
      }

      const outstandingMinor = Math.max(0, s.totalAmountMinor - s.paidAmountMinor);
      const statusLabel: PosTableCardDTO["statusLabel"] =
        outstandingMinor === 0 && s.totalAmountMinor > 0
          ? "PAID"
          : s.paidAmountMinor > 0 && outstandingMinor > 0
            ? "PARTIALLY PAID"
            : "PAYMENT PENDING";

      return {
        tableId: t.id,
        tableNumber: t.tableNumber,
        zone: t.zone,
        statusLabel,
        rawStatus: s.status,
        activeSessionId: s.id,
        sessionCode: s.sessionCode,
        totalAmountMinor: s.totalAmountMinor,
        paidAmountMinor: s.paidAmountMinor,
        outstandingMinor,
        ordersCount: countsBySession.get(s.id) ?? 0,
        billRequested: s.status === "bill_requested" || s.billRequestedAt !== null,
      };
    });
  });
}

export async function getPosSessionBill(
  restaurantId: string,
  sessionOrTableId: string,
  role: Role
): Promise<PosBillDetailDTO> {
  requirePermission(role, "tables:pos_collect");

  return withTenantTransaction(restaurantId, async (tx) => {
    let sess = (
      await tx
        .select()
        .from(tableSessions)
        .where(
          and(
            eq(tableSessions.restaurantId, restaurantId),
            eq(tableSessions.id, sessionOrTableId)
          )
        )
        .limit(1)
    )[0];

    if (!sess) {
      sess = (
        await tx
          .select()
          .from(tableSessions)
          .where(
            and(
              eq(tableSessions.restaurantId, restaurantId),
              eq(tableSessions.diningTableId, sessionOrTableId),
              inArray(tableSessions.status, ["open", "bill_requested", "partially_paid"])
            )
          )
          .orderBy(desc(tableSessions.createdAt))
          .limit(1)
      )[0];
    }

    if (!sess) {
      throw new NotFoundError("No active dine-in bill session found for this table");
    }

    const orderRows = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.tableSessionId, sess.id)))
      .orderBy(asc(orders.createdAt));

    const activeOrders = orderRows.filter((o) => o.status !== "cancelled");
    const orderIds = activeOrders.map((o) => o.id);
    const itemRows =
      orderIds.length > 0
        ? await tx
            .select()
            .from(orderItems)
            .where(
              and(eq(orderItems.restaurantId, restaurantId), inArray(orderItems.orderId, orderIds))
            )
            .orderBy(asc(orderItems.createdAt))
        : [];

    const itemsByOrder = new Map<string, typeof itemRows>();
    for (const i of itemRows) {
      const list = itemsByOrder.get(i.orderId) ?? [];
      list.push(i);
      itemsByOrder.set(i.orderId, list);
    }

    const paymentRows = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.restaurantId, restaurantId), eq(payments.tableSessionId, sess.id)))
      .orderBy(asc(payments.createdAt));

    const paidRows = paymentRows.filter((p) => p.status === "paid");

    const subtotalMinor = activeOrders.reduce((s, o) => s + o.subtotalMinor, 0);
    const discountMinor = activeOrders.reduce((s, o) => s + o.discountMinor, 0);
    const taxMinor = activeOrders.reduce((s, o) => s + o.taxMinor, 0);
    const serviceChargeMinor = activeOrders.reduce((s, o) => s + o.serviceChargeMinor, 0);
    const totalBillMinor = activeOrders.reduce((s, o) => s + o.totalMinor, 0);
    const previouslyPaidMinor = paidRows.reduce(
      (s, p) => s + Math.max(0, p.amountMinor - p.refundedAmountMinor),
      0
    );
    const outstandingMinor = Math.max(0, totalBillMinor - previouslyPaidMinor);

    return {
      session: {
        id: sess.id,
        sessionCode: sess.sessionCode,
        tableId: sess.diningTableId,
        tableNumber: sess.tableNumberSnapshot,
        status: sess.status,
        guestName: sess.guestName,
        guestPhone: sess.guestPhone,
        billRequestedAtIso: sess.billRequestedAt?.toISOString() ?? null,
        settledAtIso: sess.settledAt?.toISOString() ?? null,
      },
      orders: activeOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        paymentStatus: o.paymentStatus,
        subtotalMinor: o.subtotalMinor,
        discountMinor: o.discountMinor,
        taxMinor: o.taxMinor,
        serviceChargeMinor: o.serviceChargeMinor,
        totalMinor: o.totalMinor,
        createdAtIso: o.createdAt.toISOString(),
        items: (itemsByOrder.get(o.id) ?? []).map((i) => ({
          id: i.id,
          dishName: i.dishNameSnapshot,
          variantName: i.variantNameSnapshot,
          quantity: i.quantity,
          unitBasePriceMinor: i.unitBasePriceMinor,
          unitModifiersTotalMinor: i.unitModifiersTotalMinor,
          lineTotalMinor: i.lineTotalMinor,
        })),
      })),
      payments: paidRows.map((p) => ({
        id: p.id,
        method: p.method,
        paymentChannel: p.paymentChannel,
        amountMinor: p.amountMinor,
        refundedAmountMinor: p.refundedAmountMinor,
        status: p.status,
        receiptNumber: p.receiptNumber,
        createdAtIso: p.createdAt.toISOString(),
      })),
      totals: {
        subtotalMinor,
        discountMinor,
        taxMinor,
        serviceChargeMinor,
        totalBillMinor,
        previouslyPaidMinor,
        outstandingMinor,
      },
    };
  });
}

export const collectPosPaymentSchema = z.object({
  tableSessionId: z.string().uuid(),
  amountMinor: z.coerce.number().int().min(1, "Payment amount must be greater than zero"),
  method: z.enum(["cash", "upi", "card_online", "pay_at_counter"]),
  reference: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(6).max(128).optional(),
});

export async function collectPosPayment(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "tables:pos_collect");
  const input = collectPosPaymentSchema.parse(rawInput);
  const idempotencyKey = input.idempotencyKey || `pos_${crypto.randomUUID()}`;

  const result = await withTenantTransaction(restaurantId, async (tx) => {
    // 1. Idempotency check
    const existingPay = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.restaurantId, restaurantId),
          eq(payments.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);
    if (existingPay[0]) {
      return { idempotentReplay: true, paymentId: existingPay[0].id, settled: false, receiptNumber: null };
    }

    // 2. Lock table_session FOR UPDATE to guard against concurrent duplicate/overpayments
    const lockedRes = await tx.execute<{
      id: string;
      dining_table_id: string;
      table_number_snapshot: string;
      status: string;
      total_amount_minor: number;
      paid_amount_minor: number;
    }>(sql`
      SELECT id, dining_table_id, table_number_snapshot, status, total_amount_minor, paid_amount_minor
      FROM public.table_sessions
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id = ${input.tableSessionId}::pg_catalog.uuid
      FOR UPDATE
    `);
    const sess = lockedRes.rows[0];
    if (!sess) {
      throw new NotFoundError("Table session not found");
    }
    if (sess.status === "completed") {
      throw new ConflictError("This table session has already been settled in full");
    }

    const activeOrders = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.restaurantId, restaurantId), eq(orders.tableSessionId, sess.id)));
    const nonCancelled = activeOrders.filter((o) => o.status !== "cancelled");
    const totalBillMinor = nonCancelled.reduce((s, o) => s + o.totalMinor, 0);

    const paidRows = await tx
      .select({ amountMinor: payments.amountMinor, refundedAmountMinor: payments.refundedAmountMinor })
      .from(payments)
      .where(
        and(
          eq(payments.restaurantId, restaurantId),
          eq(payments.tableSessionId, sess.id),
          eq(payments.status, "paid")
        )
      );
    const alreadyPaidMinor = paidRows.reduce(
      (s, p) => s + Math.max(0, p.amountMinor - p.refundedAmountMinor),
      0
    );
    const remainingMinor = Math.max(0, totalBillMinor - alreadyPaidMinor);

    if (remainingMinor <= 0) {
      throw new ConflictError("No remaining balance to collect for this table");
    }
    if (input.amountMinor > remainingMinor) {
      throw new ValidationError(
        `Amount exceeds remaining table balance of ₹${(remainingMinor / 100).toFixed(2)}`
      );
    }

    const receiptNumber = `RCT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const [insertedPayment] = await tx
      .insert(payments)
      .values({
        restaurantId,
        orderId: nonCancelled[0]?.id ?? null,
        tableSessionId: sess.id,
        provider: "manual_pos",
        providerTransactionId: input.reference || receiptNumber,
        idempotencyKey,
        method: input.method,
        paymentChannel: input.method,
        receiptNumber,
        amountMinor: input.amountMinor,
        currency: "INR",
        status: "paid",
        recordedByUserId: actor.userId,
        rawMetadata: { collectedVia: "counter_pos", reference: input.reference ?? null },
      })
      .returning({ id: payments.id });

    const nextPaidMinor = alreadyPaidMinor + input.amountMinor;
    const isSettled = nextPaidMinor >= totalBillMinor;

    await tx
      .update(tableSessions)
      .set({
        totalAmountMinor: totalBillMinor,
        paidAmountMinor: nextPaidMinor,
        status: isSettled ? "completed" : "partially_paid",
        settledAt: isSettled ? now : null,
        closedAt: isSettled ? now : null,
        updatedAt: now,
      })
      .where(and(eq(tableSessions.restaurantId, restaurantId), eq(tableSessions.id, sess.id)));

    // Sync orders & table status cleanly
    for (const ord of nonCancelled) {
      await tx
        .update(orders)
        .set({
          paymentStatus: isSettled ? "paid" : "partially_paid",
          ...(isSettled && ord.status !== "completed" ? { status: "completed", completedAt: now } : {}),
          updatedAt: now,
        })
        .where(and(eq(orders.restaurantId, restaurantId), eq(orders.id, ord.id)));
    }

    await tx
      .update(diningTables)
      .set({
        status: isSettled ? "available" : "partially_paid",
        updatedAt: now,
      })
      .where(
        and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.id, sess.dining_table_id))
      );

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: isSettled ? "pos.session_settled" : "pos.partial_payment_collected",
      resourceType: "table_session",
      resourceId: sess.id,
      metadata: {
        tableNumber: sess.table_number_snapshot,
        amountMinor: input.amountMinor,
        method: input.method,
        receiptNumber,
        nextPaidMinor,
        totalBillMinor,
        isSettled,
      },
    });

    return {
      idempotentReplay: false,
      paymentId: insertedPayment!.id,
      settled: isSettled,
      receiptNumber,
      tableNumber: sess.table_number_snapshot,
      totalBillMinor,
      paidMinor: nextPaidMinor,
      remainingMinor: Math.max(0, totalBillMinor - nextPaidMinor),
    };
  });

  if (!result.idempotentReplay) {
    emitRealtimeEvent({
      restaurantId,
      rooms: [`restaurant:${restaurantId}:admin`, `table_session:${input.tableSessionId}`],
      event: "table:payment_updated",
      data: {
        tableSessionId: input.tableSessionId,
        settled: result.settled,
        receiptNumber: result.receiptNumber,
        paidMinor: result.paidMinor,
        remainingMinor: result.remainingMinor,
      },
    });

    if (result.settled) {
      emitRealtimeEvent({
        restaurantId,
        rooms: [`table_session:${input.tableSessionId}`, `restaurant:${restaurantId}:admin`],
        event: "table:settled_thank_you",
        data: {
          tableSessionId: input.tableSessionId,
          tableNumber: result.tableNumber,
          title: "Thank you for visiting!",
          message:
            "We appreciate your visit. Thank you for dining with us. We hope to see you again!",
          receiptNumber: result.receiptNumber,
        },
      });
    }
  }

  return result;
}
