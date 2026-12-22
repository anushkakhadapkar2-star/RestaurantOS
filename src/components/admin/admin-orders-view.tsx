"use client";

import * as React from "react";
import { Check, CheckCircle2, ChefHat, RefreshCw, Search, Truck, X, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDateTime, formatTimeOnly } from "@/lib/date-format";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { OrderDetailDTO, OrderStatus } from "@/modules/orders/service";
import { formatMoney } from "@/modules/tenancy/currency";

const STATUS_BADGE: Record<
  OrderStatus,
  { label: string; variant: "warning" | "info" | "brand" | "success" | "neutral" | "danger" }
> = {
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "info" },
  preparing: { label: "Preparing", variant: "brand" },
  ready: { label: "Ready", variant: "success" },
  served: { label: "Served", variant: "success" },
  out_for_delivery: { label: "Out for Delivery", variant: "info" },
  completed: { label: "Completed", variant: "neutral" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

const FILTER_TABS: Array<{ id: "all" | OrderStatus; label: string }> = [
  { id: "all", label: "All" },
  { id: "pending", label: "New / Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "preparing", label: "Preparing" },
  { id: "ready", label: "Ready" },
  { id: "served", label: "Served" },
  { id: "out_for_delivery", label: "Out for Delivery" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export function AdminOrdersView({
  initialOrders,
  currency,
  countryCode,
}: {
  initialOrders: OrderDetailDTO[];
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [orders, setOrders] = React.useState<OrderDetailDTO[]>(initialOrders);
  const [statusFilter, setStatusFilter] = React.useState<"all" | OrderStatus>("all");
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<OrderDetailDTO | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const reload = React.useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/v1/admin/orders", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders ?? []);
        setSelected((prev) =>
          prev ? (data.orders as OrderDetailDTO[]).find((o) => o.id === prev.id) ?? null : null
        );
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    const t = setInterval(() => reload(true), 10_000);
    return () => clearInterval(t);
  }, [reload]);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "admin" },
    events: {
      "order:created": () => reload(true),
      "order:status_changed": () => reload(true),
      "table:payment_updated": () => reload(true),
      "delivery:status_changed": () => reload(true),
    },
  });

  React.useEffect(() => {
    if (!selected) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSelected(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, search]);

  const updateStatus = async (orderId: string, nextStatus: OrderStatus, note?: string) => {
    setBusyId(orderId);
    try {
      const res = await fetch(`/api/v1/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status", status: nextStatus, note }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Status update failed", description: data.error, tone: "error" });
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      if (selected?.id === orderId) setSelected(data.order);
      toast({
        title: `${data.order.orderNumber} → ${nextStatus.replaceAll("_", " ")}`,
        tone: "success",
      });
    } finally {
      setBusyId(null);
    }
  };

  const collectPayment = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const res = await fetch(`/api/v1/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "collect_payment" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to mark paid", description: data.error, tone: "error" });
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      if (selected?.id === orderId) setSelected(data.order);
      toast({ title: `Payment collected for ${data.order.orderNumber}`, tone: "success" });
    } finally {
      setBusyId(null);
    }
  };

  const getNextActions = (order: OrderDetailDTO): Array<{
    status: OrderStatus;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> => {
    switch (order.status) {
      case "pending":
        return [{ status: "confirmed", label: "Confirm Order", icon: CheckCircle2 }];
      case "confirmed":
        return [{ status: "preparing", label: "Start Preparing", icon: ChefHat }];
      case "preparing":
        return [{ status: "ready", label: "Mark Ready", icon: Check }];
      case "ready":
        if (order.orderType === "delivery") {
          return [{ status: "out_for_delivery", label: "Dispatch Delivery", icon: Truck }];
        }
        if (order.orderType === "dine_in") {
          return [
            { status: "served", label: "Mark Served", icon: Check },
            { status: "completed", label: "Complete Order", icon: CheckCircle2 },
          ];
        }
        return [{ status: "completed", label: "Complete Order", icon: Check }];
      case "served":
        return [{ status: "completed", label: "Complete Order", icon: Check }];
      case "out_for_delivery":
        return [{ status: "completed", label: "Mark Delivered", icon: Check }];
      default:
        return [];
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => {
            const count =
              tab.id === "all"
                ? orders.length
                : orders.filter((o) => o.status === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                  statusFilter === tab.id
                    ? "bg-[#d92323] text-white"
                    : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                )}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, name, phone..."
              className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>
          <button
            type="button"
            onClick={() => reload(false)}
            aria-label="Refresh orders"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Orders Grid / Table */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center text-xs text-gray-500">
            No orders match this status or search filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((order) => {
            const meta = STATUS_BADGE[order.status];
            const actions = getNextActions(order);
            return (
              <Card
                key={order.id}
                className="flex flex-col justify-between border-gray-200 transition-shadow hover:shadow-md"
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelected(order)}
                          className="font-mono text-sm font-extrabold text-gray-900 hover:text-[#d92323] cursor-pointer"
                        >
                          {order.orderNumber}
                        </button>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-gray-500">
                        {formatTimeOnly(order.createdAtIso)}{" "}
                        · <span className="capitalize">{order.orderType.replace("_", "-")}</span>
                        {order.tableNumber ? ` (${order.tableNumber})` : ""}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                        {formatMoney(order.totalMinor, currency, countryCode)}
                      </p>
                      <p className="text-[11px] capitalize text-gray-500">
                        {order.paymentStatus}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-gray-50 p-3 text-xs">
                    <p className="font-bold text-gray-900">
                      {order.customerName} ·{" "}
                      <span className="font-normal text-gray-600">{order.customerPhone}</span>
                    </p>
                    <ul className="mt-2 space-y-1 text-gray-600">
                      {order.items.map((item) => (
                        <li key={item.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            {item.quantity}× {item.dishName}
                            {item.variantName ? ` (${item.variantName})` : ""}
                          </span>
                          <span className="tabular-nums font-mono font-medium text-gray-800">
                            {formatMoney(item.lineTotalMinor, currency, countryCode)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {actions.map((act) => {
                      const Icon = act.icon;
                      return (
                        <button
                          key={act.status}
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => updateStatus(order.id, act.status)}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#d92323] px-3 text-xs font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {act.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSelected(order)}
                      className="h-9 rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Slide-Over Full Order Details */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Order ${selected.orderNumber} details`}
          onClick={() => setSelected(null)}
        >
          <div
            className="animate-fade-in flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-base font-extrabold text-gray-900">
                    {selected.orderNumber}
                  </h2>
                  <Badge variant={STATUS_BADGE[selected.status].variant}>
                    {STATUS_BADGE[selected.status].label}
                  </Badge>
                </div>
                <p className="text-xs text-gray-500">
                  Placed {formatDateTime(selected.createdAtIso)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close order details"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-6 text-xs">
              <div className="grid grid-cols-2 gap-4 rounded-2xl bg-gray-50 p-4">
                <div>
                  <p className="font-bold uppercase tracking-wider text-gray-400">Customer</p>
                  <p className="mt-1 font-bold text-gray-900">{selected.customerName}</p>
                  <p className="text-gray-600">{selected.customerPhone}</p>
                  {selected.customerEmail && (
                    <p className="text-gray-500">{selected.customerEmail}</p>
                  )}
                </div>
                <div>
                  <p className="font-bold uppercase tracking-wider text-gray-400">Payment</p>
                  <p className="mt-1 font-bold capitalize text-gray-900">
                    {selected.paymentMethod.replaceAll("_", " ")}
                  </p>
                  <p className="capitalize text-gray-600">Status: {selected.paymentStatus}</p>
                  {selected.paymentStatus === "unpaid" && selected.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => collectPayment(selected.id)}
                      className="mt-2 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      Mark Paid
                    </button>
                  )}
                </div>
              </div>

              {selected.deliveryAddress && (
                <div className="rounded-2xl border border-gray-200 p-4">
                  <p className="font-bold uppercase tracking-wider text-gray-400">
                    Delivery Address
                  </p>
                  <p className="mt-1 text-gray-800">
                    {selected.deliveryAddress.line1}
                    {selected.deliveryAddress.line2 ? `, ${selected.deliveryAddress.line2}` : ""}
                    , {selected.deliveryAddress.city} {selected.deliveryAddress.postalCode}
                  </p>
                  {selected.deliveryAddress.landmark && (
                    <p className="mt-1 text-gray-500">
                      Note: {selected.deliveryAddress.landmark}
                    </p>
                  )}
                  {selected.deliveryAssignment && (
                    <div className="mt-2 border-t border-gray-100 pt-2 text-[11px] text-gray-600">
                      <p className="font-bold text-gray-800">
                        Partner: {selected.deliveryAssignment.partnerName} ({selected.deliveryAssignment.partnerPhone})
                      </p>
                      <p className="capitalize">
                        Delivery Stage: {selected.deliveryAssignment.status.replaceAll("_", " ")}
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <p className="mb-2 font-bold uppercase tracking-wider text-gray-400">
                  Ordered Items
                </p>
                <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200">
                  {selected.items.map((item) => (
                    <li key={item.id} className="flex justify-between gap-3 p-3.5">
                      <div>
                        <p className="font-bold text-gray-900">
                          {item.quantity}× {item.dishName}
                          {item.variantName ? ` (${item.variantName})` : ""}
                        </p>
                        {item.modifiers.length > 0 && (
                          <p className="text-gray-500">
                            {item.modifiers.map((m) => m.optionName).join(" · ")}
                          </p>
                        )}
                      </div>
                      <span className="tabular-nums font-mono font-bold text-gray-900">
                        {formatMoney(item.lineTotalMinor, currency, countryCode)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {selected.events.length > 0 && (
                <div>
                  <p className="mb-2 font-bold uppercase tracking-wider text-gray-400">
                    Status History
                  </p>
                  <ul className="space-y-2 rounded-2xl border border-gray-200 p-4">
                    {selected.events.map((ev) => (
                      <li key={ev.id} className="flex items-center justify-between gap-2">
                        <span className="font-semibold capitalize text-gray-800">
                          {ev.toStatus.replaceAll("_", " ")}
                          {ev.note ? ` · ${ev.note}` : ""}
                        </span>
                        <span className="font-mono text-[11px] text-gray-400">
                          {formatTimeOnly(ev.createdAtIso)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-gray-200 bg-gray-50 p-5">
              <div className="flex items-center justify-between text-sm font-extrabold text-gray-900">
                <span>Order Total</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(selected.totalMinor, currency, countryCode)}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {getNextActions(selected).map((act) => (
                  <button
                    key={act.status}
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => updateStatus(selected.id, act.status)}
                    className="h-10 flex-1 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                  >
                    {act.label}
                  </button>
                ))}
                {selected.status !== "completed" && selected.status !== "cancelled" && (
                  <button
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => {
                      if (window.confirm(`Cancel order ${selected.orderNumber}? Stock will be restored.`)) {
                        updateStatus(selected.id, "cancelled", "Cancelled by admin");
                      }
                    }}
                    className="inline-flex h-10 items-center gap-1 rounded-xl border border-rose-300 bg-white px-4 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Order
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
