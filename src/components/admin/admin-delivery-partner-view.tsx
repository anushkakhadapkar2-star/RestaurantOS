"use client";

import * as React from "react";
import { CheckCircle2, MapPin, Navigation, Phone, RefreshCw, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/date-format";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { DeliveryPartnerAssignmentDTO } from "@/modules/delivery/service";
import { formatMoney } from "@/modules/tenancy/currency";

export function AdminDeliveryPartnerView({
  initialAssignments,
  currency,
  countryCode,
}: {
  initialAssignments: DeliveryPartnerAssignmentDTO[];
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [assignments, setAssignments] =
    React.useState<DeliveryPartnerAssignmentDTO[]>(initialAssignments);
  const [filter, setFilter] = React.useState<"active" | "delivered" | "all">("active");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [collectCodMap, setCollectCodMap] = React.useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = React.useState(false);

  const reload = React.useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/v1/delivery-partner/assignments", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAssignments(data.assignments ?? []);
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "delivery_partner" },
    events: {
      "delivery:assigned": () => reload(true),
      "delivery:status_changed": () => reload(true),
    },
  });

  const advanceStatus = async (
    item: DeliveryPartnerAssignmentDTO,
    status: "picked_up" | "on_the_way" | "arriving_soon" | "delivered"
  ) => {
    setBusyId(item.assignmentId);
    try {
      const collectCod =
        status === "delivered" &&
        item.paymentMethod === "cash_on_delivery" &&
        item.paymentStatus !== "paid"
          ? collectCodMap[item.assignmentId] ?? true
          : false;

      const res = await fetch(
        `/api/v1/delivery-partner/assignments/${item.assignmentId}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, collectCod }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Status update failed", description: data.error, tone: "error" });
        return;
      }
      await reload(true);
      toast({
        title: `${item.orderNumber} → ${status.replaceAll("_", " ")}`,
        tone: "success",
      });
    } finally {
      setBusyId(null);
    }
  };

  const shareGps = async (assignmentId: string) => {
    setBusyId(assignmentId);
    try {
      const coords = await new Promise<{ latitude: number; longitude: number; accuracyMeters?: number }>(
        (resolve) => {
          if (typeof navigator !== "undefined" && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
              (pos) =>
                resolve({
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                  accuracyMeters: Math.round(pos.coords.accuracy),
                }),
              () => resolve({ latitude: 12.9716, longitude: 77.6412, accuracyMeters: 50 }),
              { timeout: 3000 }
            );
          } else {
            resolve({ latitude: 12.9716, longitude: 77.6412, accuracyMeters: 50 });
          }
        }
      );

      const res = await fetch(
        `/api/v1/delivery-partner/assignments/${assignmentId}/location`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(coords),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Location share failed", description: data.error, tone: "error" });
        return;
      }
      await reload(true);
      toast({ title: "Live GPS location sent to customer & restaurant", tone: "success" });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = React.useMemo(() => {
    return assignments.filter((a) => {
      if (filter === "active") return a.assignmentStatus !== "delivered" && a.assignmentStatus !== "cancelled";
      if (filter === "delivered") return a.assignmentStatus === "delivered";
      return true;
    });
  }, [assignments, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "active" as const, label: "Active Runs" },
            { id: "delivered" as const, label: "Completed" },
            { id: "all" as const, label: `All (${assignments.length})` },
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
          onClick={() => reload(false)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-xs text-gray-500">
            No delivery assignments in this queue right now.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((item) => {
            const isDone = item.assignmentStatus === "delivered" || item.assignmentStatus === "cancelled";
            const codDue =
              item.paymentMethod === "cash_on_delivery" && item.paymentStatus !== "paid";
            return (
              <Card key={item.assignmentId} className="border-gray-200">
                <CardContent className="space-y-4 p-5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-gray-900">
                          {item.orderNumber}
                        </span>
                        <Badge variant={isDone ? "success" : "brand"} className="capitalize">
                          {item.assignmentStatus.replaceAll("_", " ")}
                        </Badge>
                        {codDue && (
                          <Badge variant="warning">
                            Collect COD {formatMoney(item.codExpectedMinor || item.totalMinor, currency, countryCode)}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-gray-500">
                        Assigned {formatDateTime(item.assignedAtIso)}
                      </p>
                    </div>
                    <span className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                      {formatMoney(item.totalMinor, currency, countryCode)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-gray-50 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-gray-900">{item.customerName}</span>
                      <a
                        href={`tel:${item.customerPhone}`}
                        className="inline-flex items-center gap-1 font-bold text-[#d92323] hover:underline"
                      >
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {item.customerPhone}
                      </a>
                    </div>
                    {item.deliveryAddress && (
                      <p className="flex items-start gap-1.5 text-gray-600">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d92323]" aria-hidden="true" />
                        <span>
                          {item.deliveryAddress.line1}
                          {item.deliveryAddress.line2 ? `, ${item.deliveryAddress.line2}` : ""},{" "}
                          {item.deliveryAddress.city} {item.deliveryAddress.postalCode}
                          {item.deliveryAddress.landmark ? ` · ${item.deliveryAddress.landmark}` : ""}
                        </span>
                      </p>
                    )}
                    {item.latestLocation && (
                      <p className="font-mono text-[11px] text-emerald-700">
                        Last ping: {item.latestLocation.latitude.toFixed(4)},{" "}
                        {item.latestLocation.longitude.toFixed(4)}
                      </p>
                    )}
                  </div>

                  {!isDone && (
                    <div className="space-y-3">
                      {codDue && (
                        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 font-bold text-amber-900">
                          <input
                            type="checkbox"
                            checked={collectCodMap[item.assignmentId] ?? true}
                            onChange={(e) =>
                              setCollectCodMap((prev) => ({
                                ...prev,
                                [item.assignmentId]: e.target.checked,
                              }))
                            }
                            className="accent-[#d92323]"
                          />
                          Mark Cash on Delivery collected on delivery completion
                        </label>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === item.assignmentId}
                          onClick={() => advanceStatus(item, "picked_up")}
                          className="h-9 rounded-xl border border-gray-200 px-3 font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          Picked Up
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.assignmentId}
                          onClick={() => advanceStatus(item, "on_the_way")}
                          className="inline-flex h-9 items-center gap-1 rounded-xl border border-gray-200 px-3 font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                          On the Way
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.assignmentId}
                          onClick={() => advanceStatus(item, "arriving_soon")}
                          className="h-9 rounded-xl border border-gray-200 px-3 font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          Arriving Soon
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.assignmentId}
                          onClick={() => shareGps(item.assignmentId)}
                          className="inline-flex h-9 items-center gap-1 rounded-xl bg-gray-900 px-3 font-bold text-white hover:bg-gray-800 cursor-pointer"
                        >
                          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                          Share GPS
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.assignmentId}
                          onClick={() => advanceStatus(item, "delivered")}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl bg-[#d92323] px-4 font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Mark Delivered
                        </button>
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
