"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { OrdersChart } from "@/components/dashboard/overview/orders-chart";
import { RevenueChart } from "@/components/dashboard/overview/revenue-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DishImage } from "@/components/ui/dish-image";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { AdminOverviewDTO, AnalyticsPeriod } from "@/modules/analytics/service";
import { formatMoney } from "@/modules/tenancy/currency";

const PERIOD_OPTIONS: Array<{ id: AnalyticsPeriod; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "year", label: "Year" },
];

export function AdminOverviewView({
  initialData,
  currency,
  countryCode,
  restaurantName,
}: {
  initialData: AdminOverviewDTO;
  currency: string;
  countryCode: string;
  restaurantName: string;
}) {
  const [data, setData] = React.useState<AdminOverviewDTO>(initialData);
  const [period, setPeriod] = React.useState<AnalyticsPeriod>(initialData.period);
  const [loading, setLoading] = React.useState(false);

  const loadPeriod = React.useCallback(async (nextPeriod: AnalyticsPeriod) => {
    setPeriod(nextPeriod);
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/overview?period=${nextPeriod}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as AdminOverviewDTO;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "admin" },
    events: {
      "order:created": () => loadPeriod(period),
      "order:status_changed": () => loadPeriod(period),
      "table:payment_updated": () => loadPeriod(period),
    },
  });

  const maxSold = Math.max(...data.bestsellingDishes.map((d) => d.quantitySold), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-gray-900">
            {restaurantName} · Operations Overview
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Live metrics computed directly from PostgreSQL orders and dish inventory.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-gray-200 bg-white p-1">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => loadPeriod(opt.id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer",
                  period === opt.id
                    ? "bg-[#d92323] text-white"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => loadPeriod(period)}
            aria-label="Refresh dashboard"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* 4 Core Operational KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border-gray-200 border-t-2 border-t-[#d92323]">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-gray-500">Today&apos;s Revenue</p>
            <p className="mt-2 tabular-nums font-mono text-2xl font-extrabold text-gray-900">
              {formatMoney(data.kpis.todayRevenueMinor, currency, countryCode)}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {period === "today"
                ? `Avg order: ${formatMoney(data.kpis.averageOrderValueMinor, currency, countryCode)}`
                : `${data.periodLabel}: ${formatMoney(data.kpis.periodRevenueMinor, currency, countryCode)}`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-gray-200 border-t-2 border-t-[#161618]">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-gray-500">Today&apos;s Orders</p>
            <p className="mt-2 tabular-nums font-mono text-2xl font-extrabold text-gray-900">
              {data.kpis.todayOrders}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {period === "today"
                ? `${data.kpis.completedOrders} completed today`
                : `${data.kpis.periodOrders} orders in ${data.periodLabel.toLowerCase()}`}
            </p>
          </CardContent>
        </Card>

        <Card className="border-gray-200 border-t-2 border-t-[#ffbc0d]">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-gray-500">Active / Pending Orders</p>
            <p className="mt-2 tabular-nums font-mono text-2xl font-extrabold text-gray-900">
              {data.kpis.pendingOrders}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              <Link href="/orders" className="font-semibold text-[#d92323] hover:underline">
                Open live order queue →
              </Link>
            </p>
          </CardContent>
        </Card>

        <Card className="border-gray-200 border-t-2 border-t-emerald-600">
          <CardContent className="p-5">
            <p className="text-xs font-semibold text-gray-500">Low-Stock Dishes</p>
            <p className="mt-2 tabular-nums font-mono text-2xl font-extrabold text-gray-900">
              {data.kpis.lowStockCount}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              <Link href="/stock" className="font-semibold text-[#d92323] hover:underline">
                Manage inventory →
              </Link>
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Secondary Live Operations Strip */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="border-gray-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-gray-500">30-Day Revenue</p>
            <p className="mt-1 tabular-nums font-mono text-base font-extrabold text-gray-900">
              {formatMoney(data.kpis.monthlyRevenueMinor, currency, countryCode)}
            </p>
            <p className="mt-0.5 text-[11px] text-gray-400">
              Annual: {formatMoney(data.kpis.yearlyRevenueMinor, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card className="border-gray-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-gray-500">Active Table Sessions</p>
            <p className="mt-1 tabular-nums font-mono text-base font-extrabold text-gray-900">
              {data.kpis.activeTableSessionsCount}
            </p>
            <Link href="/pos" className="mt-0.5 inline-block text-[11px] font-semibold text-[#d92323] hover:underline">
              Open Counter POS →
            </Link>
          </CardContent>
        </Card>
        <Card className="border-gray-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-gray-500">Bills Pending / Partial</p>
            <p className="mt-1 tabular-nums font-mono text-base font-extrabold text-amber-700">
              {data.kpis.pendingPaymentsCount} / {data.kpis.partiallyPaidCount}
            </p>
            <Link href="/reports" className="mt-0.5 inline-block text-[11px] font-semibold text-[#d92323] hover:underline">
              Payment ledger →
            </Link>
          </CardContent>
        </Card>
        <Card className="border-gray-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold text-gray-500">Active Deliveries</p>
            <p className="mt-1 tabular-nums font-mono text-base font-extrabold text-gray-900">
              {data.kpis.activeDeliveryOrdersCount}
            </p>
            <Link href="/delivery" className="mt-0.5 inline-block text-[11px] font-semibold text-[#d92323] hover:underline">
              Dispatch board →
            </Link>
          </CardContent>
        </Card>
      </section>

      {/* Revenue & Channel Charts */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <RevenueChart
            data={data.revenueSeries}
            currency={currency}
            countryCode={countryCode}
            periodLabel={data.periodLabel}
          />
        </div>
        <div className="xl:col-span-5">
          <OrdersChart data={data.channelSeries} periodLabel={data.periodLabel} />
        </div>
      </section>

      {/* Bestsellers & Low-Stock Dishes */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Bestselling Dishes ({data.periodLabel})</CardTitle>
              <CardDescription>Aggregated from real non-cancelled orders</CardDescription>
            </div>
            <Link href="/dishes" className="text-xs font-bold text-[#d92323] hover:underline">
              Manage Dishes
            </Link>
          </CardHeader>
          <CardContent>
            {data.bestsellingDishes.length === 0 ? (
              <p className="py-10 text-center text-xs text-gray-500">
                No completed or active dish orders recorded in this period yet.
              </p>
            ) : (
              <div className="space-y-4">
                {data.bestsellingDishes.map((dish, idx) => {
                  const pct = Math.round((dish.quantitySold / maxSold) * 100);
                  return (
                    <div key={`${dish.name}-${idx}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                            <DishImage
                              src={dish.imageSrc}
                              alt={dish.name}
                              sizes="40px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-gray-900">
                              {dish.name}
                            </p>
                            <p className="text-xs text-gray-500">{dish.categoryName}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="tabular-nums font-mono text-xs font-bold text-gray-900">
                            {formatMoney(dish.revenueMinor, currency, countryCode)}
                          </p>
                          <p className="text-[11px] text-gray-500">
                            {dish.quantitySold} sold
                            {dish.estimatedProfitMinor !== null
                              ? ` · Profit ${formatMoney(dish.estimatedProfitMinor, currency, countryCode)}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full rounded-full bg-[#d92323]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Low-Stock Alerts</CardTitle>
              <CardDescription>Items at or below reorder threshold</CardDescription>
            </div>
            <Link href="/stock" className="text-xs font-bold text-[#d92323] hover:underline">
              Restock
            </Link>
          </CardHeader>
          <CardContent>
            {data.lowStockDishes.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 p-4 text-xs font-medium text-emerald-800">
                All tracked dishes are well stocked above their thresholds.
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {data.lowStockDishes.map((item) => (
                  <li
                    key={item.dishId}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate font-bold text-gray-900">{item.name}</p>
                        <p className="text-[11px] text-gray-500">
                          Threshold: {item.lowStockThreshold}
                        </p>
                      </div>
                    </div>
                    <Badge variant={item.stockQuantity === 0 ? "danger" : "warning"}>
                      {item.stockQuantity === 0 ? "Out of Stock" : `${item.stockQuantity} left`}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Recent Orders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent Orders</CardTitle>
            <CardDescription>Latest customer orders from the database</CardDescription>
          </div>
          <Link href="/orders" className="text-xs font-bold text-[#d92323] hover:underline">
            View All Orders →
          </Link>
        </CardHeader>
        <CardContent>
          {data.recentOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-200 py-10 text-center text-xs text-gray-500">
              No orders placed yet. Orders from the customer website will appear here immediately.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="py-2.5 pr-4">Order</th>
                    <th className="py-2.5 pr-4">Customer</th>
                    <th className="py-2.5 pr-4">Mode</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Payment</th>
                    <th className="py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {data.recentOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-gray-50">
                      <td className="py-3 pr-4 font-mono font-bold text-gray-900">
                        {ord.orderNumber}
                      </td>
                      <td className="py-3 pr-4 font-medium text-gray-800">
                        {ord.customerName}
                      </td>
                      <td className="py-3 pr-4 capitalize text-gray-500">
                        {ord.orderType.replace("_", "-")}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge
                          variant={
                            ord.status === "completed"
                              ? "success"
                              : ord.status === "cancelled"
                                ? "danger"
                                : ord.status === "pending"
                                  ? "warning"
                                  : "info"
                          }
                        >
                          {ord.status.replaceAll("_", " ")}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 capitalize text-gray-600">
                        {ord.paymentStatus}
                      </td>
                      <td className="py-3 text-right tabular-nums font-mono font-bold text-gray-900">
                        {formatMoney(ord.totalMinor, currency, countryCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
