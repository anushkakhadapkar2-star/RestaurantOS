import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { withTenantTransaction } from "@/db";
import {
  auditLogs,
  categories,
  customerProfiles,
  deliveryAssignments,
  dishInventory,
  dishes,
  orderItems,
  orders,
  restaurants,
} from "@/db/schema";
import { resolveDishImage } from "@/modules/dashboard/food-catalog";
import type { OrderDetailDTO, OrderStatus } from "@/modules/orders/service";
import { listAdminOrders } from "@/modules/orders/service";

export type AnalyticsPeriod = "today" | "yesterday" | "7d" | "30d" | "year" | "custom";

export interface AdminOverviewDTO {
  period: AnalyticsPeriod;
  periodLabel: string;
  kpis: {
    todayOrders: number;
    todayRevenueMinor: number;
    monthlyRevenueMinor: number;
    yearlyRevenueMinor: number;
    totalOrdersAllTime: number;
    totalRevenueAllTimeMinor: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    pendingPaymentsCount: number;
    partiallyPaidCount: number;
    paidBillsCount: number;
    activeTableSessionsCount: number;
    activeDeliveryOrdersCount: number;
    totalDishesSoldPeriod: number;
    periodOrders: number;
    periodRevenueMinor: number;
    averageOrderValueMinor: number;
    lowStockCount: number;
  };
  lowStockDishes: Array<{
    dishId: string;
    name: string;
    categoryName: string;
    imageSrc: string;
    stockQuantity: number;
    lowStockThreshold: number;
    isAvailable: boolean;
  }>;
  bestsellingDishes: Array<{
    dishId: string | null;
    name: string;
    categoryName: string;
    imageSrc: string;
    quantitySold: number;
    revenueMinor: number;
    ordersCount: number;
    estimatedProfitMinor: number | null;
  }>;
  statusBreakdown: Array<{
    status: OrderStatus;
    label: string;
    count: number;
  }>;
  revenueSeries: Array<{
    label: string;
    revenueMinor: number;
    ordersCount: number;
  }>;
  channelSeries: Array<{
    label: string;
    dineIn: number;
    delivery: number;
    takeaway: number;
  }>;
  recentOrders: OrderDetailDTO[];
}

function getTodayStartInTimezone(timeZone: string): Date {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const ymd = fmt.format(now);
  const utcMid = new Date(`${ymd}T00:00:00Z`);
  const tzParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
  }).formatToParts(now);
  const offsetText = tzParts.find((p) => p.type === "timeZoneName")?.value ?? "GMT+05:30";
  const match = offsetText.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return utcMid;
  const sign = match[1] === "-" ? -1 : 1;
  const hrs = Number(match[2] ?? 0);
  const mins = Number(match[3] ?? 0);
  const offsetMs = sign * (hrs * 60 + mins) * 60_000;
  return new Date(utcMid.getTime() - offsetMs);
}

const STATUS_LABELS: Array<{ status: OrderStatus; label: string }> = [
  { status: "pending", label: "Pending" },
  { status: "confirmed", label: "Confirmed" },
  { status: "preparing", label: "Preparing" },
  { status: "ready", label: "Ready" },
  { status: "served", label: "Served" },
  { status: "out_for_delivery", label: "Out for Delivery" },
  { status: "completed", label: "Completed" },
  { status: "cancelled", label: "Cancelled" },
];

export async function getAdminOverviewAnalytics(
  restaurantId: string,
  period: AnalyticsPeriod = "today",
  customRange?: { from?: string | null; to?: string | null }
): Promise<AdminOverviewDTO> {
  const data = await withTenantTransaction(restaurantId, async (tx) => {
    const [rest] = await tx
      .select({ timezone: restaurants.timezone })
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);

    const timeZone = rest?.timezone ?? "Asia/Kolkata";
    const todayStart = getTodayStartInTimezone(timeZone);
    const tomorrowStart = new Date(todayStart.getTime() + 86_400_000);
    const yesterdayStart = new Date(todayStart.getTime() - 86_400_000);
    const monthStart = new Date(todayStart.getTime() - 29 * 86_400_000);
    const yearStart = new Date(todayStart.getTime() - 364 * 86_400_000);

    let periodStart = todayStart;
    let periodEnd = tomorrowStart;
    let periodDays = 1;

    if (period === "yesterday") {
      periodStart = yesterdayStart;
      periodEnd = todayStart;
      periodDays = 1;
    } else if (period === "7d") {
      periodStart = new Date(todayStart.getTime() - 6 * 86_400_000);
      periodDays = 7;
    } else if (period === "30d") {
      periodStart = monthStart;
      periodDays = 30;
    } else if (period === "year") {
      periodStart = yearStart;
      periodDays = 365;
    } else if (period === "custom" && customRange?.from) {
      periodStart = new Date(customRange.from);
      periodEnd = customRange.to ? new Date(`${customRange.to}T23:59:59Z`) : tomorrowStart;
      periodDays = Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / 86_400_000));
    }

    const allOrders = await tx
      .select()
      .from(orders)
      .where(eq(orders.restaurantId, restaurantId));

    const allPeriodOrders = allOrders.filter(
      (o) => o.createdAt >= periodStart && o.createdAt < periodEnd
    );
    const allTodayOrders = allOrders.filter((o) => o.createdAt >= todayStart);

    const nonCancelledAll = allOrders.filter((o) => o.status !== "cancelled");
    const nonCancelledToday = allTodayOrders.filter((o) => o.status !== "cancelled");
    const nonCancelledMonth = nonCancelledAll.filter((o) => o.createdAt >= monthStart);
    const nonCancelledYear = nonCancelledAll.filter((o) => o.createdAt >= yearStart);
    const nonCancelledPeriod = allPeriodOrders.filter((o) => o.status !== "cancelled");

    const todayRevenueMinor = nonCancelledToday.reduce((s, o) => s + o.totalMinor, 0);
    const monthlyRevenueMinor = nonCancelledMonth.reduce((s, o) => s + o.totalMinor, 0);
    const yearlyRevenueMinor = nonCancelledYear.reduce((s, o) => s + o.totalMinor, 0);
    const totalRevenueAllTimeMinor = nonCancelledAll.reduce((s, o) => s + o.totalMinor, 0);
    const periodRevenueMinor = nonCancelledPeriod.reduce((s, o) => s + o.totalMinor, 0);
    const averageOrderValueMinor =
      nonCancelledPeriod.length > 0
        ? Math.round(periodRevenueMinor / nonCancelledPeriod.length)
        : 0;

    const pendingOrdersCount = allOrders.filter((o) =>
      ["pending", "confirmed", "preparing", "ready", "served", "out_for_delivery"].includes(o.status)
    ).length;

    const completedTodayCount = allTodayOrders.filter((o) => o.status === "completed").length;
    const cancelledOrdersCount = allPeriodOrders.filter((o) => o.status === "cancelled").length;

    const pendingPaymentsCount = nonCancelledAll.filter(
      (o) => o.paymentStatus === "unpaid" || o.paymentStatus === "pending"
    ).length;
    const partiallyPaidCount = nonCancelledAll.filter(
      (o) => o.paymentStatus === "partially_paid"
    ).length;
    const paidBillsCount = nonCancelledAll.filter((o) => o.paymentStatus === "paid").length;

    const activeSessionsRes = await tx.execute<{ cnt: string }>(sql`
      SELECT COUNT(*)::pg_catalog.text AS cnt
      FROM public.table_sessions
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND status IN ('open', 'bill_requested', 'partially_paid')
    `);
    const activeTableSessionsCount = Number(activeSessionsRes.rows[0]?.cnt ?? 0);

    const activeDeliveryOrdersCount = await tx
      .select({ id: deliveryAssignments.id })
      .from(deliveryAssignments)
      .where(
        and(
          eq(deliveryAssignments.restaurantId, restaurantId),
          sql`${deliveryAssignments.status} IN ('assigned', 'picked_up', 'on_the_way', 'arriving_soon')`
        )
      )
      .then((r) => r.length);

    // Low-stock tracked dishes
    const catRows = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.restaurantId, restaurantId));
    const catNameById = new Map(catRows.map((c) => [c.id, c.name]));

    const trackedDishes = await tx
      .select({
        id: dishes.id,
        name: dishes.name,
        slug: dishes.slug,
        imageKey: dishes.imageKey,
        categoryId: dishes.categoryId,
        isAvailable: dishes.isAvailable,
        trackInventory: dishes.trackInventory,
        stockQuantity: dishInventory.stockQuantity,
        lowStockThreshold: dishInventory.lowStockThreshold,
      })
      .from(dishes)
      .leftJoin(dishInventory, eq(dishInventory.dishId, dishes.id))
      .where(
        and(
          eq(dishes.restaurantId, restaurantId),
          isNull(dishes.deletedAt),
          eq(dishes.trackInventory, true)
        )
      );

    const lowStockDishes = trackedDishes
      .filter((d) => (d.stockQuantity ?? 0) <= (d.lowStockThreshold ?? 5))
      .sort((a, b) => (a.stockQuantity ?? 0) - (b.stockQuantity ?? 0))
      .map((d) => ({
        dishId: d.id,
        name: d.name,
        categoryName: catNameById.get(d.categoryId) ?? "Menu",
        imageSrc: resolveDishImage(d.imageKey, d.slug, d.name),
        stockQuantity: d.stockQuantity ?? 0,
        lowStockThreshold: d.lowStockThreshold ?? 5,
        isAvailable: d.isAvailable,
      }));

    // Dish analytics + profitability from real order_items in period
    const dishMetaRows = await tx
      .select({
        id: dishes.id,
        slug: dishes.slug,
        imageKey: dishes.imageKey,
        categoryId: dishes.categoryId,
        costPriceMinor: dishes.costPriceMinor,
      })
      .from(dishes)
      .where(eq(dishes.restaurantId, restaurantId));
    const dishMetaById = new Map(dishMetaRows.map((d) => [d.id, d]));

    const topRows = await tx
      .select({
        dishId: orderItems.dishId,
        dishName: orderItems.dishNameSnapshot,
        qtySum: sql<string>`COALESCE(SUM(${orderItems.quantity}), 0)::pg_catalog.text`,
        revSum: sql<string>`COALESCE(SUM(${orderItems.lineTotalMinor}), 0)::pg_catalog.text`,
        ordersCnt: sql<string>`COUNT(DISTINCT ${orderItems.orderId})::pg_catalog.text`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(
        and(
          eq(orders.restaurantId, restaurantId),
          gte(orders.createdAt, periodStart),
          lte(orders.createdAt, periodEnd),
          sql`${orders.status} <> 'cancelled'`
        )
      )
      .groupBy(orderItems.dishId, orderItems.dishNameSnapshot)
      .orderBy(desc(sql`SUM(${orderItems.quantity})`))
      .limit(15);

    const bestsellingDishes = topRows.map((r) => {
      const meta = r.dishId ? dishMetaById.get(r.dishId) : undefined;
      const qtySold = Number(r.qtySum);
      const revMinor = Number(r.revSum);
      const costMinor = meta?.costPriceMinor ?? null;
      return {
        dishId: r.dishId,
        name: r.dishName,
        categoryName: meta ? (catNameById.get(meta.categoryId) ?? "Menu") : "Menu",
        imageSrc: resolveDishImage(meta?.imageKey, meta?.slug ?? r.dishName, r.dishName),
        quantitySold: qtySold,
        revenueMinor: revMinor,
        ordersCount: Number(r.ordersCnt),
        estimatedProfitMinor:
          costMinor !== null ? revMinor - costMinor * qtySold : null,
      };
    });

    const totalDishesSoldPeriod = bestsellingDishes.reduce((s, d) => s + d.quantitySold, 0);

    const countsByStatus = new Map<OrderStatus, number>();
    for (const o of allPeriodOrders) {
      const st = o.status as OrderStatus;
      countsByStatus.set(st, (countsByStatus.get(st) ?? 0) + 1);
    }
    const statusBreakdown = STATUS_LABELS.map((s) => ({
      status: s.status,
      label: s.label,
      count: countsByStatus.get(s.status) ?? 0,
    }));

    const revenueSeries: AdminOverviewDTO["revenueSeries"] = [];
    const channelSeries: AdminOverviewDTO["channelSeries"] = [];

    if (period === "today" || period === "yesterday") {
      const hourFmt = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hour: "numeric",
        hour12: false,
      });
      const buckets = [
        { label: "11 AM", min: 0, max: 12 },
        { label: "1 PM", min: 12, max: 15 },
        { label: "4 PM", min: 15, max: 18 },
        { label: "7 PM", min: 18, max: 21 },
        { label: "10 PM", min: 21, max: 24 },
      ];
      for (const b of buckets) {
        const matching = allPeriodOrders.filter((o) => {
          const hr = Number(hourFmt.format(o.createdAt)) % 24;
          return hr >= b.min && hr < b.max;
        });
        const valid = matching.filter((o) => o.status !== "cancelled");
        revenueSeries.push({
          label: b.label,
          revenueMinor: valid.reduce((s, o) => s + o.totalMinor, 0),
          ordersCount: valid.length,
        });
        channelSeries.push({
          label: b.label,
          dineIn: valid.filter((o) => o.orderType === "dine_in").length,
          delivery: valid.filter((o) => o.orderType === "delivery").length,
          takeaway: valid.filter((o) => o.orderType === "takeaway").length,
        });
      }
    } else {
      const shortFmt = new Intl.DateTimeFormat("en-US", {
        timeZone,
        month: "short",
        day: "numeric",
      });
      const stepDays = periodDays <= 10 ? 1 : Math.max(1, Math.ceil(periodDays / 7));
      for (let d = 0; d < periodDays; d += stepDays) {
        const start = new Date(periodStart.getTime() + d * 86_400_000);
        const end = new Date(
          periodStart.getTime() + Math.min(d + stepDays, periodDays) * 86_400_000
        );
        const label = shortFmt.format(start);
        const matching = nonCancelledPeriod.filter(
          (o) => o.createdAt >= start && o.createdAt < end
        );
        revenueSeries.push({
          label,
          revenueMinor: matching.reduce((s, o) => s + o.totalMinor, 0),
          ordersCount: matching.length,
        });
        channelSeries.push({
          label,
          dineIn: matching.filter((o) => o.orderType === "dine_in").length,
          delivery: matching.filter((o) => o.orderType === "delivery").length,
          takeaway: matching.filter((o) => o.orderType === "takeaway").length,
        });
      }
    }

    return {
      kpis: {
        todayOrders: nonCancelledToday.length,
        todayRevenueMinor,
        monthlyRevenueMinor,
        yearlyRevenueMinor,
        totalOrdersAllTime: nonCancelledAll.length,
        totalRevenueAllTimeMinor,
        pendingOrders: pendingOrdersCount,
        completedOrders: completedTodayCount,
        cancelledOrders: cancelledOrdersCount,
        pendingPaymentsCount,
        partiallyPaidCount,
        paidBillsCount,
        activeTableSessionsCount,
        activeDeliveryOrdersCount,
        totalDishesSoldPeriod,
        periodOrders: nonCancelledPeriod.length,
        periodRevenueMinor,
        averageOrderValueMinor,
        lowStockCount: lowStockDishes.length,
      },
      lowStockDishes,
      bestsellingDishes,
      statusBreakdown,
      revenueSeries,
      channelSeries,
    };
  });

  const recentOrders = await listAdminOrders(restaurantId, { limit: 15 });

  const periodLabel =
    period === "today"
      ? "Today"
      : period === "yesterday"
        ? "Yesterday"
        : period === "7d"
          ? "This Week"
          : period === "30d"
            ? "This Month"
            : period === "year"
              ? "This Year"
              : "Custom Range";

  return {
    period,
    periodLabel,
    ...data,
    recentOrders,
  };
}

export async function listAdminCustomers(restaurantId: string) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(customerProfiles)
      .where(eq(customerProfiles.restaurantId, restaurantId))
      .orderBy(desc(customerProfiles.totalSpentMinor))
      .limit(100);

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      totalOrders: c.totalOrders,
      totalSpentMinor: c.totalSpentMinor,
      lastOrderAtIso: c.lastOrderAt?.toISOString() ?? null,
      isBlocked: c.isBlocked,
      internalNotes: c.internalNotes,
      createdAtIso: c.createdAt.toISOString(),
    }));
  });
}

export async function listAdminAuditLogs(restaurantId: string, limit = 100) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.restaurantId, restaurantId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit);

    return rows.map((a) => ({
      id: a.id,
      action: a.action,
      actorRole: a.actorRole,
      actorUserId: a.actorUserId,
      resourceType: a.resourceType,
      resourceId: a.resourceId,
      metadata: a.metadata,
      createdAtIso: a.createdAt.toISOString(),
    }));
  });
}
