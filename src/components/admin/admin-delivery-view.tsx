"use client";

import * as React from "react";
import { CheckCircle2, MapPin, Phone, RefreshCw, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { OrderDetailDTO } from "@/modules/orders/service";
import type { AdminStaffMemberDTO } from "@/modules/staff/service";
import { formatMoney } from "@/modules/tenancy/currency";

const DELIVERY_BADGE: Record<
  string,
  { label: string; variant: "warning" | "info" | "brand" | "success" | "neutral" }
> = {
  unassigned: { label: "Unassigned", variant: "warning" },
  assigned: { label: "Assigned", variant: "info" },
  picked_up: { label: "Picked Up", variant: "brand" },
  on_the_way: { label: "On the Way", variant: "brand" },
  in_transit: { label: "Out for Delivery", variant: "brand" },
  arriving_soon: { label: "Arriving Soon", variant: "info" },
  delivered: { label: "Delivered", variant: "success" },
};

export function AdminDeliveryView({
  initialOrders,
  staff,
  currency,
  countryCode,
}: {
  initialOrders: OrderDetailDTO[];
  staff: AdminStaffMemberDTO[];
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [orders, setOrders] = React.useState<OrderDetailDTO[]>(initialOrders);
  const [filter, setFilter] = React.useState<"active" | "completed" | "all">("active");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const activeStaff = React.useMemo(
    () =>
      [...staff]
        .filter((s) => s.isActive)
        .sort((a, b) =>
          (a.role === "delivery_partner" ? 0 : 1) - (b.role === "delivery_partner" ? 0 : 1)
        ),
    [staff]
  );

  const reload = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/v1/admin/orders?orderType=delivery", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders ?? []);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "admin" },
    events: {
      "order:created": () => reload(),
      "order:status_changed": () => reload(),
      "delivery:status_changed": () => reload(),
      "delivery:location_updated": () => reload(),
    },
  });

  const updateDelivery = async (
    orderId: string,
    payload: {
      assignedStaffId?: string | null;
      deliveryStatus?: "unassigned" | "assigned" | "picked_up" | "in_transit" | "delivered";
    }
  ) => {
    setBusyId(orderId);
    try {
      const res = await fetch(`/api/v1/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delivery", ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Delivery update failed", description: data.error, tone: "error" });
        return;
      }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      toast({
        title: `Updated delivery for ${data.order.orderNumber}`,
        tone: "success",
      });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = React.useMemo(() => {
    return orders.filter((o) => {
      if (filter === "active") {
        return o.status !== "completed" && o.status !== "cancelled";
      }
      if (filter === "completed") {
        return o.status === "completed";
      }
      return true;
    });
  }, [orders, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "active" as const, label: "Active Deliveries" },
            { id: "completed" as const, label: "Delivered" },
            { id: "all" as const, label: `All (${orders.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={cn(
                "rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer",
                filter === tab.id
                  ? "bg-[#d92323] text-white"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={reload}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-gray-500">
            No delivery orders in this view.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((ord) => {
            const dStatus = ord.deliveryStatus ?? "unassigned";
            const badge = DELIVERY_BADGE[dStatus] ?? DELIVERY_BADGE.unassigned!;
            const canDispatch = ord.status === "ready";
            const canComplete = ord.status === "ready" || ord.status === "out_for_delivery";

            return (
              <Card key={ord.id} className="border-gray-200">
                <CardContent className="space-y-4 p-5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-gray-900">
                          {ord.orderNumber}
                        </span>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                        <Badge variant="neutral" className="capitalize">
                          Order: {ord.status.replaceAll("_", " ")}
                        </Badge>
                      </div>
                      <p className="mt-1 text-gray-500">
                        {ord.items.map((i) => `${i.quantity}× ${i.dishName}`).join(", ")}
                      </p>
                    </div>
                    <span className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                      {formatMoney(ord.totalMinor, currency, countryCode)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-gray-50 p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-gray-900">{ord.customerName}</span>
                      <span className="inline-flex items-center gap-1 text-gray-600">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {ord.customerPhone}
                      </span>
                    </div>
                    {ord.deliveryAddress && (
                      <p className="flex items-start gap-1.5 text-gray-600">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d92323]" aria-hidden="true" />
                        <span>
                          {ord.deliveryAddress.line1}
                          {ord.deliveryAddress.line2 ? `, ${ord.deliveryAddress.line2}` : ""},{" "}
                          {ord.deliveryAddress.city} {ord.deliveryAddress.postalCode}
                          {ord.deliveryAddress.landmark ? ` · ${ord.deliveryAddress.landmark}` : ""}
                        </span>
                      </p>
                    )}
                    {ord.deliveryAssignment?.latestLocation && (
                      <p className="font-mono text-[11px] text-emerald-700">
                        Live GPS: {ord.deliveryAssignment.latestLocation.latitude.toFixed(4)},{" "}
                        {ord.deliveryAssignment.latestLocation.longitude.toFixed(4)}
                      </p>
                    )}
                  </div>

                  {ord.status !== "completed" && ord.status !== "cancelled" && (
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <select
                        disabled={busyId === ord.id}
                        value={ord.assignedStaffId ?? ""}
                        onChange={(e) =>
                          updateDelivery(ord.id, {
                            assignedStaffId: e.target.value || null,
                            deliveryStatus: e.target.value ? "assigned" : "unassigned",
                          })
                        }
                        aria-label={`Assign rider for ${ord.orderNumber}`}
                        className="h-9 flex-1 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold"
                      >
                        <option value="">Assign delivery staff...</option>
                        {activeStaff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.role})
                          </option>
                        ))}
                      </select>

                      <div className="flex gap-2">
                        {canDispatch && (
                          <button
                            type="button"
                            disabled={busyId === ord.id}
                            onClick={() =>
                              updateDelivery(ord.id, { deliveryStatus: "in_transit" })
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gray-900 px-3.5 font-bold text-white hover:bg-gray-800 cursor-pointer"
                          >
                            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                            Out for Delivery
                          </button>
                        )}
                        {canComplete && (
                          <button
                            type="button"
                            disabled={busyId === ord.id}
                            onClick={() =>
                              updateDelivery(ord.id, { deliveryStatus: "delivered" })
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-3.5 font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Mark Delivered
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
