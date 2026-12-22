import crypto from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import { diningTables, orders, payments, tableSessions } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { emitRealtimeEvent } from "@/modules/realtime/emitter";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { ConflictError, NotFoundError, ValidationError } from "@/server/errors";

export type TableOperationalStatus =
  | "available"
  | "occupied"
  | "order_placed"
  | "bill_requested"
  | "payment_pending"
  | "partially_paid"
  | "paid"
  | "reserved";

export interface TableSessionSummaryDTO {
  id: string;
  sessionCode: string;
  tableId: string;
  tableNumber: string;
  status: string;
  guestName: string | null;
  guestPhone: string | null;
  totalAmountMinor: number;
  paidAmountMinor: number;
  outstandingMinor: number;
  ordersCount: number;
  billRequestedAtIso: string | null;
  settledAtIso: string | null;
  thankYouShownAtIso: string | null;
  createdAtIso: string;
}

export interface TableWithSessionDTO {
  id: string;
  tableNumber: string;
  label: string | null;
  zone: string;
  capacity: number;
  status: TableOperationalStatus;
  qrToken: string;
  isActive: boolean;
  activeSession: TableSessionSummaryDTO | null;
}

export async function listTablesWithStatus(
  restaurantId: string,
  includeInactive = false
): Promise<TableWithSessionDTO[]> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const tblRows = await tx
      .select()
      .from(diningTables)
      .where(
        includeInactive
          ? eq(diningTables.restaurantId, restaurantId)
          : and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.isActive, true))
      )
      .orderBy(asc(diningTables.tableNumber));

    if (tblRows.length === 0) return [];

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
      const orderRows = await tx
        .select({ tableSessionId: orders.tableSessionId, status: orders.status })
        .from(orders)
        .where(
          and(
            eq(orders.restaurantId, restaurantId),
            inArray(orders.tableSessionId, sessionIds)
          )
        );
      for (const o of orderRows) {
        if (!o.tableSessionId || o.status === "cancelled") continue;
        countsBySession.set(o.tableSessionId, (countsBySession.get(o.tableSessionId) ?? 0) + 1);
      }
    }

    return tblRows.map((tbl) => {
      const sess = sessionByTable.get(tbl.id) ?? null;
      const outstandingMinor = sess
        ? Math.max(0, sess.totalAmountMinor - sess.paidAmountMinor)
        : 0;

      let computedStatus: TableOperationalStatus = tbl.status as TableOperationalStatus;
      if (sess) {
        if (sess.status === "bill_requested") computedStatus = "bill_requested";
        else if (sess.paidAmountMinor > 0 && outstandingMinor > 0) computedStatus = "partially_paid";
        else if (outstandingMinor > 0 && tbl.status === "payment_pending") {
          computedStatus = "payment_pending";
        } else if (outstandingMinor > 0) computedStatus = "order_placed";
        else computedStatus = tbl.status === "available" ? "occupied" : (tbl.status as TableOperationalStatus);
      }

      return {
        id: tbl.id,
        tableNumber: tbl.tableNumber,
        label: tbl.label,
        zone: tbl.zone,
        capacity: tbl.capacity,
        status: computedStatus,
        qrToken: tbl.qrToken,
        isActive: tbl.isActive,
        activeSession: sess
          ? {
              id: sess.id,
              sessionCode: sess.sessionCode,
              tableId: sess.diningTableId,
              tableNumber: sess.tableNumberSnapshot,
              status: sess.status,
              guestName: sess.guestName,
              guestPhone: sess.guestPhone,
              totalAmountMinor: sess.totalAmountMinor,
              paidAmountMinor: sess.paidAmountMinor,
              outstandingMinor,
              ordersCount: countsBySession.get(sess.id) ?? 0,
              billRequestedAtIso: sess.billRequestedAt?.toISOString() ?? null,
              settledAtIso: sess.settledAt?.toISOString() ?? null,
              thankYouShownAtIso: sess.thankYouShownAt?.toISOString() ?? null,
              createdAtIso: sess.createdAt.toISOString(),
            }
          : null,
      };
    });
  });
}

export const tableCreateSchema = z.object({
  tableNumber: z.string().trim().min(1).max(32).transform((s) => s.toUpperCase()),
  label: z.string().trim().max(80).nullable().optional(),
  zone: z.string().trim().min(1).max(80).default("Main Hall"),
  capacity: z.coerce.number().int().min(1).max(40).default(4),
});

export const tableUpdateSchema = z.object({
  tableNumber: z.string().trim().min(1).max(32).transform((s) => s.toUpperCase()).optional(),
  label: z.string().trim().max(80).nullable().optional(),
  zone: z.string().trim().min(1).max(80).optional(),
  capacity: z.coerce.number().int().min(1).max(40).optional(),
  status: z
    .enum([
      "available",
      "occupied",
      "order_placed",
      "bill_requested",
      "payment_pending",
      "partially_paid",
      "paid",
      "reserved",
    ])
    .optional(),
  isActive: z.boolean().optional(),
  rotateQr: z.boolean().optional(),
});

export async function createDiningTable(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "tables:write_rotate_qr");
  const input = tableCreateSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const existing = await tx
      .select({ id: diningTables.id })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.restaurantId, restaurantId),
          eq(diningTables.tableNumber, input.tableNumber)
        )
      )
      .limit(1);
    if (existing[0]) {
      throw new ConflictError(`Table '${input.tableNumber}' already exists`);
    }

    const qrToken = `qr_${crypto.randomBytes(12).toString("hex")}`;
    const [created] = await tx
      .insert(diningTables)
      .values({
        restaurantId,
        tableNumber: input.tableNumber,
        label: input.label ?? null,
        zone: input.zone,
        capacity: input.capacity,
        status: "available",
        qrToken,
        isActive: true,
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "table.created",
      resourceType: "dining_table",
      resourceId: created!.id,
      metadata: { tableNumber: created!.tableNumber, capacity: created!.capacity },
    });

    return created!;
  });
}

export async function updateDiningTable(
  restaurantId: string,
  tableId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "tables:write_rotate_qr");
  const input = tableUpdateSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [tbl] = await tx
      .select()
      .from(diningTables)
      .where(and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.id, tableId)))
      .limit(1);
    if (!tbl) throw new NotFoundError("Dining table not found");

    if (input.status === "available") {
      const activeSess = await tx
        .select({
          id: tableSessions.id,
          totalAmountMinor: tableSessions.totalAmountMinor,
          paidAmountMinor: tableSessions.paidAmountMinor,
        })
        .from(tableSessions)
        .where(
          and(
            eq(tableSessions.restaurantId, restaurantId),
            eq(tableSessions.diningTableId, tableId),
            inArray(tableSessions.status, ["open", "bill_requested", "partially_paid"])
          )
        )
        .limit(1);

      if (activeSess[0] && activeSess[0].totalAmountMinor > activeSess[0].paidAmountMinor) {
        throw new ConflictError(
          "Cannot mark table AVAILABLE while an active table session has an unpaid balance"
        );
      }
    }

    const [updated] = await tx
      .update(diningTables)
      .set({
        ...(input.tableNumber !== undefined ? { tableNumber: input.tableNumber } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.zone !== undefined ? { zone: input.zone } : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.rotateQr ? { qrToken: `qr_${crypto.randomBytes(12).toString("hex")}` } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(diningTables.restaurantId, restaurantId), eq(diningTables.id, tableId)))
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "table.updated",
      resourceType: "dining_table",
      resourceId: tableId,
      metadata: { tableNumber: updated!.tableNumber, status: updated!.status },
    });

    return updated!;
  });
}

export async function validateTableForDineIn(
  restaurantId: string,
  params: { tableNumber?: string | null; qrToken?: string | null; diningTableId?: string | null }
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const cleanNumber = params.tableNumber?.trim().toUpperCase();
    const [tbl] = await tx
      .select()
      .from(diningTables)
      .where(
        and(
          eq(diningTables.restaurantId, restaurantId),
          params.diningTableId
            ? eq(diningTables.id, params.diningTableId)
            : cleanNumber
              ? eq(diningTables.tableNumber, cleanNumber)
              : eq(diningTables.qrToken, params.qrToken?.trim() ?? ""),
          eq(diningTables.isActive, true)
        )
      )
      .limit(1);

    if (!tbl) {
      throw new NotFoundError("Table not found or inactive");
    }
    if (params.qrToken && tbl.qrToken !== params.qrToken.trim()) {
      throw new ValidationError("QR code does not match this dining table");
    }
    if (tbl.status === "reserved") {
      throw new ConflictError(`Table ${tbl.tableNumber} is currently reserved`);
    }

    const [activeSession] = await tx
      .select()
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.restaurantId, restaurantId),
          eq(tableSessions.diningTableId, tbl.id),
          inArray(tableSessions.status, ["open", "bill_requested", "partially_paid"])
        )
      )
      .orderBy(desc(tableSessions.createdAt))
      .limit(1);

    // Also inspect latest settled session within 15 minutes for thank-you display
    const [latestCompleted] = !activeSession
      ? await tx
          .select()
          .from(tableSessions)
          .where(
            and(
              eq(tableSessions.restaurantId, restaurantId),
              eq(tableSessions.diningTableId, tbl.id),
              eq(tableSessions.status, "completed")
            )
          )
          .orderBy(desc(tableSessions.settledAt))
          .limit(1)
      : [null];

    const sessionRow = activeSession ?? null;
    const sessionOrders = sessionRow
      ? await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.restaurantId, restaurantId),
              eq(orders.tableSessionId, sessionRow.id)
            )
          )
          .orderBy(asc(orders.createdAt))
      : [];

    const sessionPayments = sessionRow
      ? await tx
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.restaurantId, restaurantId),
              eq(payments.tableSessionId, sessionRow.id),
              eq(payments.status, "paid")
            )
          )
          .orderBy(asc(payments.createdAt))
      : [];

    return {
      table: {
        id: tbl.id,
        tableNumber: tbl.tableNumber,
        label: tbl.label,
        zone: tbl.zone,
        capacity: tbl.capacity,
        status: tbl.status,
      },
      activeSession: sessionRow
        ? {
            id: sessionRow.id,
            sessionCode: sessionRow.sessionCode,
            status: sessionRow.status,
            guestName: sessionRow.guestName,
            totalAmountMinor: sessionRow.totalAmountMinor,
            paidAmountMinor: sessionRow.paidAmountMinor,
            outstandingMinor: Math.max(0, sessionRow.totalAmountMinor - sessionRow.paidAmountMinor),
            billRequestedAtIso: sessionRow.billRequestedAt?.toISOString() ?? null,
            settledAtIso: sessionRow.settledAt?.toISOString() ?? null,
            thankYouShownAtIso: sessionRow.thankYouShownAt?.toISOString() ?? null,
            orders: sessionOrders.map((o) => ({
              id: o.id,
              orderNumber: o.orderNumber,
              status: o.status,
              paymentStatus: o.paymentStatus,
              totalMinor: o.totalMinor,
              createdAtIso: o.createdAt.toISOString(),
            })),
            payments: sessionPayments.map((p) => ({
              id: p.id,
              amountMinor: p.amountMinor,
              method: p.method,
              receiptNumber: p.receiptNumber,
              createdAtIso: p.createdAt.toISOString(),
            })),
          }
        : null,
      recentSettledSession:
        latestCompleted &&
        latestCompleted.settledAt &&
        Date.now() - latestCompleted.settledAt.getTime() < 15 * 60_000
          ? {
              id: latestCompleted.id,
              sessionCode: latestCompleted.sessionCode,
              settledAtIso: latestCompleted.settledAt.toISOString(),
              thankYouShownAtIso: latestCompleted.thankYouShownAt?.toISOString() ?? null,
              totalAmountMinor: latestCompleted.totalAmountMinor,
            }
          : null,
    };
  });
}

export async function requestFinalBillForTable(
  restaurantId: string,
  params: { sessionId?: string | null; tableNumber?: string | null },
  actor: { userId: string | null; role: string }
) {
  const result = await withTenantTransaction(restaurantId, async (tx) => {
    let sess: typeof tableSessions.$inferSelect | undefined;
    if (params.sessionId) {
      const rows = await tx
        .select()
        .from(tableSessions)
        .where(
          and(
            eq(tableSessions.restaurantId, restaurantId),
            eq(tableSessions.id, params.sessionId)
          )
        )
        .limit(1);
      sess = rows[0];
    } else if (params.tableNumber) {
      const cleanNumber = params.tableNumber.trim().toUpperCase();
      const rows = await tx
        .select()
        .from(tableSessions)
        .where(
          and(
            eq(tableSessions.restaurantId, restaurantId),
            eq(tableSessions.tableNumberSnapshot, cleanNumber),
            inArray(tableSessions.status, ["open", "bill_requested", "partially_paid"])
          )
        )
        .orderBy(desc(tableSessions.createdAt))
        .limit(1);
      sess = rows[0];
    }

    if (!sess) {
      throw new NotFoundError("No open dine-in session found for this table");
    }
    if (sess.status === "completed") {
      throw new ConflictError("This table session has already been settled and completed");
    }
    if (sess.totalAmountMinor <= 0) {
      throw new ValidationError("Place at least one order before requesting the final bill");
    }

    const now = new Date();
    const [updatedSess] = await tx
      .update(tableSessions)
      .set({
        status: sess.paidAmountMinor > 0 ? "partially_paid" : "bill_requested",
        billRequestedAt: sess.billRequestedAt ?? now,
        updatedAt: now,
      })
      .where(and(eq(tableSessions.restaurantId, restaurantId), eq(tableSessions.id, sess.id)))
      .returning();

    await tx
      .update(diningTables)
      .set({
        status: sess.paidAmountMinor > 0 ? "partially_paid" : "bill_requested",
        updatedAt: now,
      })
      .where(
        and(
          eq(diningTables.restaurantId, restaurantId),
          eq(diningTables.id, sess.diningTableId)
        )
      );

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "table.bill_requested",
      resourceType: "table_session",
      resourceId: sess.id,
      metadata: {
        tableNumber: sess.tableNumberSnapshot,
        totalAmountMinor: sess.totalAmountMinor,
        paidAmountMinor: sess.paidAmountMinor,
      },
    });

    return updatedSess!;
  });

  emitRealtimeEvent({
    restaurantId,
    rooms: [`restaurant:${restaurantId}:admin`, `table_session:${result.id}`],
    event: "table:bill_requested",
    data: {
      tableSessionId: result.id,
      tableNumber: result.tableNumberSnapshot,
      totalAmountMinor: result.totalAmountMinor,
      paidAmountMinor: result.paidAmountMinor,
      outstandingMinor: Math.max(0, result.totalAmountMinor - result.paidAmountMinor),
      billRequestedAtIso: result.billRequestedAt?.toISOString() ?? null,
    },
  });

  return result;
}

export async function acknowledgeThankYouPopup(restaurantId: string, sessionId: string) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [updated] = await tx
      .update(tableSessions)
      .set({ thankYouShownAt: new Date(), updatedAt: new Date() })
      .where(and(eq(tableSessions.restaurantId, restaurantId), eq(tableSessions.id, sessionId)))
      .returning();
    if (!updated) throw new NotFoundError("Table session not found");
    return updated;
  });
}
