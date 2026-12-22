"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Truck,
  Utensils,
  XCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { formatDateTime, formatTimeOnly } from "@/lib/date-format";
import { openRazorpayCheckout } from "@/lib/razorpay-checkout";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { OrderDetailDTO, OrderStatus } from "@/modules/orders/service";
import { formatMoney } from "@/modules/tenancy/currency";

interface TimelineStep {
  key: OrderStatus;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function OrderTrackingView({
  initialOrder,
  trackingToken,
  phoneParam,
  currency,
  countryCode,
  restaurantName = "Ashish Kitchen",
  onlinePaymentsEnabled = false,
}: {
  initialOrder: OrderDetailDTO;
  trackingToken?: string | null;
  phoneParam?: string | null;
  currency: string;
  countryCode: string;
  restaurantName?: string;
  onlinePaymentsEnabled?: boolean;
}) {
  const { toast } = useToast();
  const [order, setOrder] = React.useState<OrderDetailDTO>(initialOrder);
  const [refreshing, setRefreshing] = React.useState(false);
  const [cancelling, setCancelling] = React.useState(false);
  const [payingOnline, setPayingOnline] = React.useState(false);
  const [nowMs, setNowMs] = React.useState<number>(() =>
    new Date(initialOrder.createdAtIso).getTime()
  );

  React.useEffect(() => {
    const update = () => setNowMs(Date.now());
    const initTimer = setTimeout(update, 0);
    const interval = setInterval(update, 5000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, []);

  const steps: TimelineStep[] = React.useMemo(() => {
    const base: TimelineStep[] = [
      { key: "pending", label: "Placed", subtitle: "Order received by restaurant", icon: Clock },
      { key: "confirmed", label: "Confirmed", subtitle: "Kitchen accepted your order", icon: CheckCircle2 },
      { key: "preparing", label: "Preparing", subtitle: "Chefs cooking fresh dishes", icon: ChefHat },
      { key: "ready", label: "Ready", subtitle: "Packed & quality checked", icon: PackageCheck },
    ];
    if (order.orderType === "dine_in") {
      base.push({
        key: "served",
        label: "Served",
        subtitle: order.tableNumber ? `Served to ${order.tableNumber}` : "Served to your table",
        icon: Utensils,
      });
    } else if (order.orderType === "delivery") {
      base.push({
        key: "out_for_delivery",
        label: "Out for Delivery",
        subtitle: order.assignedStaffName
          ? `Courier: ${order.assignedStaffName}`
          : "Rider heading to you",
        icon: Truck,
      });
    }
    base.push({
      key: "completed",
      label: order.orderType === "delivery" ? "Delivered" : "Completed",
      subtitle: "Enjoy your meal!",
      icon: CheckCircle2,
    });
    return base;
  }, [order.orderType, order.assignedStaffName, order.tableNumber]);

  const fetchLatest = React.useCallback(
    async (silent = true) => {
      if (!silent) setRefreshing(true);
      try {
        const params = new URLSearchParams();
        if (trackingToken) params.set("token", trackingToken);
        if (phoneParam) params.set("phone", phoneParam);
        const qs = params.toString() ? `?${params.toString()}` : "";
        const res = await fetch(
          `/api/v1/orders/${encodeURIComponent(order.orderNumber)}${qs}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          if (data.order) setOrder(data.order);
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [order.orderNumber, trackingToken, phoneParam]
  );

  // Live poll while order is active (fallback alongside Socket.IO push)
  React.useEffect(() => {
    if (order.status === "completed" || order.status === "cancelled") return;
    const timer = setInterval(() => {
      fetchLatest(true);
    }, 8000);
    return () => clearInterval(timer);
  }, [order.status, fetchLatest]);

  useRealtimeRoom({
    surface: "customer",
    room: {
      kind: "order",
      orderNumber: order.orderNumber,
      token: trackingToken,
      phone: phoneParam,
    },
    enabled: order.status !== "completed" && order.status !== "cancelled",
    events: {
      "order:status_changed": () => fetchLatest(true),
      "delivery:status_changed": () => fetchLatest(true),
      "delivery:location_updated": () => fetchLatest(true),
      "table:payment_updated": () => fetchLatest(true),
    },
  });

  const currentIdx = steps.findIndex((s) => s.key === order.status);
  const graceSeconds = order.customerCancelGraceSeconds ?? 120;
  const elapsedSeconds = (nowMs - new Date(order.createdAtIso).getTime()) / 1000;
  const canCancel =
    order.status === "pending" ||
    (order.status === "confirmed" && elapsedSeconds <= graceSeconds);

  const handleCancelOrder = async () => {
    setCancelling(true);
    try {
      const res = await fetch(
        `/api/v1/orders/${encodeURIComponent(order.orderNumber)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token: trackingToken || undefined,
            phone: phoneParam || undefined,
            reason: "Cancelled by customer",
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Cannot cancel order", description: data.error, tone: "error" });
        return;
      }
      setOrder(data.order);
      toast({ title: `Order ${order.orderNumber} cancelled`, tone: "info" });
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-10">
      {/* Top Status Banner */}
      <div
        className={cn(
          "flex flex-col justify-between gap-4 rounded-3xl border p-6 sm:flex-row sm:items-center",
          order.status === "cancelled"
            ? "border-rose-200 bg-rose-50"
            : order.status === "completed"
              ? "border-emerald-200 bg-emerald-50"
              : "border-gray-200 bg-white"
        )}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-xl bg-[#d92323] px-3 py-1 font-mono text-sm font-extrabold text-white">
              {order.orderNumber}
            </span>
            <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-bold capitalize text-white">
              {order.status.replaceAll("_", " ")}
            </span>
            <span className="text-xs font-semibold capitalize text-gray-500">
              {order.orderType.replace("_", "-")}
            </span>
          </div>
          <h1 className="pt-1 text-2xl font-extrabold text-gray-900">
            {order.status === "cancelled"
              ? "Order Cancelled"
              : order.status === "completed"
                ? order.orderType === "delivery"
                  ? "Order Delivered"
                  : "Order Completed"
                : "Thank you! Your order is confirmed in our system."}
          </h1>
          <p className="text-xs text-gray-600">
            Placed {formatDateTime(order.createdAtIso)}
            {order.estimatedReadyAtIso && order.status !== "completed" && order.status !== "cancelled"
              ? ` · Estimated target: ${formatTimeOnly(order.estimatedReadyAtIso)}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onlinePaymentsEnabled &&
            order.paymentMethod === "card_online" &&
            order.paymentStatus !== "paid" &&
            order.status !== "cancelled" && (
              <button
                type="button"
                disabled={payingOnline}
                onClick={async () => {
                  setPayingOnline(true);
                  try {
                    const outcome = await openRazorpayCheckout({
                      orderNumber: order.orderNumber,
                      restaurantName,
                      customerName: order.customerName,
                      customerEmail: order.customerEmail,
                      customerPhone: order.customerPhone,
                    });
                    if (outcome.status === "paid") {
                      await fetchLatest(true);
                      toast({
                        title: "Payment verified!",
                        description: "Your online / credit card payment is confirmed.",
                        tone: "success",
                      });
                    } else if (outcome.status === "error") {
                      toast({
                        title: "Payment failed",
                        description: outcome.message,
                        tone: "error",
                      });
                    }
                  } finally {
                    setPayingOnline(false);
                  }
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
              >
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                {payingOnline ? "Opening Checkout…" : "Pay Now (Card / Online)"}
              </button>
            )}

          <button
            type="button"
            onClick={() => fetchLatest(false)}
            disabled={refreshing}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-800 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden="true" />
            Refresh Status
          </button>

          {canCancel && (
            <button
              type="button"
              disabled={cancelling}
              onClick={handleCancelOrder}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {cancelling ? "Cancelling..." : "Cancel Order"}
            </button>
          )}
        </div>
      </div>

      {/* Live Timeline */}
      {order.status !== "cancelled" ? (
        <div className="rounded-3xl border border-gray-200 bg-white p-6">
          <h2 className="mb-5 text-base font-extrabold text-gray-900">
            Live Order Timeline
          </h2>
          <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {steps.map((step, idx) => {
              const Icon = step.icon;
              const done = idx <= currentIdx;
              const active = idx === currentIdx;
              return (
                <li
                  key={step.key}
                  className={cn(
                    "relative rounded-2xl border p-4 transition-colors",
                    active
                      ? "border-[#d92323] bg-red-50/50 ring-1 ring-[#d92323]"
                      : done
                        ? "border-emerald-200 bg-emerald-50/50"
                        : "border-gray-200 bg-gray-50/50 opacity-65"
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                        active
                          ? "bg-[#d92323] text-white"
                          : done
                            ? "bg-emerald-600 text-white"
                            : "bg-gray-200 text-gray-500"
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-bold text-gray-900">{step.label}</p>
                  </div>
                  <p className="mt-2 text-xs text-gray-600">{step.subtitle}</p>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div className="rounded-2xl border border-rose-200 bg-white p-5 text-sm text-rose-800">
          <strong>Cancellation Reason:</strong>{" "}
          {order.cancellationReason ?? "Order was cancelled"}
        </div>
      )}

      {/* Details & Receipt */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-gray-200 bg-white p-6 lg:col-span-8">
          <h2 className="mb-4 text-base font-extrabold text-gray-900">
            Ordered Dishes ({order.items.length})
          </h2>
          <ul className="divide-y divide-gray-100">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 py-3.5 text-sm">
                <div>
                  <p className="font-bold text-gray-900">
                    {item.quantity}× {item.dishName}
                    {item.variantName ? ` (${item.variantName})` : ""}
                  </p>
                  {item.modifiers.length > 0 && (
                    <p className="text-xs text-gray-500">
                      {item.modifiers.map((m) => m.optionName).join(" · ")}
                    </p>
                  )}
                  {item.specialInstructions && (
                    <p className="text-xs italic text-gray-400">
                      Note: {item.specialInstructions}
                    </p>
                  )}
                </div>
                <span className="tabular-nums font-mono font-bold text-gray-900">
                  {formatMoney(item.lineTotalMinor, currency, countryCode)}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-1.5 border-t border-gray-200 pt-4 text-xs text-gray-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums font-mono">
                {formatMoney(order.subtotalMinor, currency, countryCode)}
              </span>
            </div>
            {order.discountMinor > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount ({order.couponCode})</span>
                <span className="tabular-nums font-mono font-bold">
                  -{formatMoney(order.discountMinor, currency, countryCode)}
                </span>
              </div>
            )}
            {order.deliveryFeeMinor > 0 && (
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(order.deliveryFeeMinor, currency, countryCode)}
                </span>
              </div>
            )}
            {order.serviceChargeMinor > 0 && (
              <div className="flex justify-between">
                <span>Service Charge</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(order.serviceChargeMinor, currency, countryCode)}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Taxes</span>
              <span className="tabular-nums font-mono">
                {formatMoney(order.taxMinor, currency, countryCode)}
              </span>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-2.5 text-base font-extrabold text-gray-900">
              <span>Total Amount</span>
              <span className="tabular-nums font-mono">
                {formatMoney(order.totalMinor, currency, countryCode)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-3xl border border-gray-200 bg-white p-6 space-y-3 text-xs">
            <h2 className="text-base font-extrabold text-gray-900">Delivery &amp; Payment</h2>
            <div>
              <p className="text-gray-400">Customer</p>
              <p className="font-bold text-gray-900">{order.customerName}</p>
              <p className="text-gray-600">{order.customerPhone}</p>
            </div>
            {order.deliveryAddress && (
              <div>
                <p className="flex items-center gap-1 text-gray-400">
                  <MapPin className="h-3.5 w-3.5 text-[#d92323]" aria-hidden="true" />
                  Delivery Address
                </p>
                <p className="font-medium text-gray-800">
                  {order.deliveryAddress.line1}
                  {order.deliveryAddress.line2 ? `, ${order.deliveryAddress.line2}` : ""},{" "}
                  {order.deliveryAddress.city} {order.deliveryAddress.postalCode}
                </p>
              </div>
            )}
            {order.tableNumber && (
              <div>
                <p className="text-gray-400">Dining Table</p>
                <p className="font-mono font-bold text-gray-900">{order.tableNumber}</p>
              </div>
            )}
            {order.orderType === "delivery" && order.deliveryAssignment && (
              <div className="rounded-xl bg-gray-50 p-3 space-y-1">
                <p className="font-bold text-gray-900">
                  Partner: {order.deliveryAssignment.partnerName}
                </p>
                <a
                  href={`tel:${order.deliveryAssignment.partnerPhone}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#d92323] hover:underline"
                >
                  <Phone className="h-3 w-3" aria-hidden="true" />
                  {order.deliveryAssignment.partnerPhone}
                </a>
                <p className="capitalize text-gray-600">
                  Status: {order.deliveryAssignment.status.replaceAll("_", " ")}
                </p>
                {order.deliveryAssignment.latestLocation && (
                  <p className="font-mono text-[11px] text-emerald-700">
                    GPS: {order.deliveryAssignment.latestLocation.latitude.toFixed(4)},{" "}
                    {order.deliveryAssignment.latestLocation.longitude.toFixed(4)} (
                    {formatTimeOnly(order.deliveryAssignment.latestLocation.recordedAtIso)})
                  </p>
                )}
              </div>
            )}
            <div>
              <p className="text-gray-400">Payment</p>
              <p className="font-bold capitalize text-gray-900">
                {order.paymentMethod.replaceAll("_", " ")} ·{" "}
                <span
                  className={
                    order.paymentStatus === "paid" ? "text-emerald-700" : "text-amber-700"
                  }
                >
                  {order.paymentStatus}
                </span>
              </p>
            </div>
          </div>

          <Link
            href="/menu"
            className="flex h-11 w-full items-center justify-center rounded-xl bg-gray-900 text-xs font-bold text-white hover:bg-gray-800"
          >
            Order More Food
          </Link>
        </div>
      </div>
    </div>
  );
}
