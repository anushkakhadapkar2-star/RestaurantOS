"use client";

import * as React from "react";
import { Banknote, CheckCircle2, CreditCard, Receipt, RefreshCw, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/date-format";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { PosBillDetailDTO, PosTableCardDTO } from "@/modules/pos/service";
import { formatMoney } from "@/modules/tenancy/currency";

const POS_BADGE: Record<
  PosTableCardDTO["statusLabel"],
  "success" | "warning" | "info" | "neutral"
> = {
  AVAILABLE: "neutral",
  PAID: "success",
  "PAYMENT PENDING": "warning",
  "PARTIALLY PAID": "info",
  RESERVED: "neutral",
};

export function AdminPosView({
  initialTables,
  initialSelectedId,
  currency,
  countryCode,
}: {
  initialTables: PosTableCardDTO[];
  initialSelectedId?: string | null;
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [tables, setTables] = React.useState<PosTableCardDTO[]>(initialTables);
  const [selectedTableId, setSelectedTableId] = React.useState<string | null>(
    initialSelectedId ??
      initialTables.find((t) => t.activeSessionId && t.outstandingMinor > 0)?.tableId ??
      null
  );
  const [bill, setBill] = React.useState<PosBillDetailDTO | null>(null);
  const [loadingBill, setLoadingBill] = React.useState(false);
  const [amountMajor, setAmountMajor] = React.useState("");
  const [method, setMethod] = React.useState<"cash" | "upi" | "card_online" | "pay_at_counter">(
    "cash"
  );
  const [reference, setReference] = React.useState("");
  const [collecting, setCollecting] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);

  const reloadTables = React.useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/v1/admin/pos", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTables(data.tables ?? []);
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  const loadBill = React.useCallback(async (sessionOrTableId: string) => {
    setLoadingBill(true);
    try {
      const res = await fetch(`/api/v1/admin/pos/${encodeURIComponent(sessionOrTableId)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        setBill(null);
        return;
      }
      const data = (await res.json()) as PosBillDetailDTO;
      setBill(data);
      setAmountMajor((data.totals.outstandingMinor / 100).toFixed(2).replace(/\.00$/, ""));
    } finally {
      setLoadingBill(false);
    }
  }, []);

  React.useEffect(() => {
    const active = tables.find((t) => t.tableId === selectedTableId);
    const targetId = active?.activeSessionId ?? (selectedTableId && active === undefined ? selectedTableId : null);
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      if (!targetId) {
        setBill(null);
      } else {
        void loadBill(targetId);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedTableId, tables, loadBill]);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "admin" },
    events: {
      "order:created": () => reloadTables(true),
      "table:bill_requested": () => reloadTables(true),
      "table:payment_updated": () => reloadTables(true),
    },
  });

  const handleCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill) return;
    const amountMinor = Math.round(Number(amountMajor) * 100);
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      toast({ title: "Enter a valid collection amount", tone: "error" });
      return;
    }

    setCollecting(true);
    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `pos_${crypto.randomUUID()}`
          : `pos_${Date.now()}`;

      const res = await fetch("/api/v1/admin/pos/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableSessionId: bill.session.id,
          amountMinor,
          method,
          reference: reference.trim() || undefined,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Payment failed", description: data.error, tone: "error" });
        return;
      }
      toast({
        title: data.settled
          ? `Table ${bill.session.tableNumber} settled in full!`
          : `Collected partial payment (${data.receiptNumber})`,
        description: data.receiptNumber ? `Receipt: ${data.receiptNumber}` : undefined,
        tone: "success",
      });
      setReference("");
      await reloadTables(true);
      if (data.settled) {
        setBill(null);
        setSelectedTableId(null);
      } else {
        await loadBill(bill.session.id);
      }
    } finally {
      setCollecting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Counter POS &amp; Table Settlement
          </h2>
          <p className="text-xs text-gray-500">
            Collect full or split/partial payments across Cash, UPI, and Card with instant guest receipts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => reloadTables(false)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden="true" />
          Refresh POS
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Table Cards Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5 content-start">
          {tables.map((t) => {
            const isSelected = selectedTableId === t.tableId;
            return (
              <button
                key={t.tableId}
                type="button"
                onClick={() => setSelectedTableId(t.tableId)}
                className={cn(
                  "rounded-2xl border bg-white p-4 text-left transition-[border-color,box-shadow,background-color] cursor-pointer",
                  isSelected
                    ? "border-[#d92323] ring-2 ring-[#d92323]/20"
                    : t.billRequested
                      ? "border-amber-400 bg-amber-50/30"
                      : "border-gray-200 hover:border-gray-300"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-extrabold text-gray-900">
                    {t.tableNumber}
                  </span>
                  <Badge variant={POS_BADGE[t.statusLabel]}>{t.statusLabel}</Badge>
                </div>
                <p className="mt-1 text-[11px] text-gray-500">{t.zone}</p>

                {t.activeSessionId ? (
                  <div className="mt-3 space-y-1 border-t border-gray-100 pt-2 text-xs">
                    {t.billRequested && (
                      <p className="font-bold text-amber-700">Customer requested bill</p>
                    )}
                    <div className="flex justify-between">
                      <span className="text-gray-500">Outstanding</span>
                      <span className="tabular-nums font-mono font-extrabold text-gray-900">
                        {formatMoney(t.outstandingMinor, currency, countryCode)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 border-t border-gray-100 pt-2 text-[11px] text-gray-400">
                    Ready for guests
                  </p>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Bill & Collection Panel */}
        <div className="lg:col-span-7">
          {loadingBill ? (
            <Card>
              <CardContent className="py-16 text-center text-xs text-gray-500">
                Loading active table bill...
              </CardContent>
            </Card>
          ) : !bill ? (
            <Card>
              <CardContent className="py-16 text-center text-xs text-gray-500">
                <Receipt className="mx-auto mb-2 h-6 w-6 text-gray-400" aria-hidden="true" />
                Select an occupied table with a pending or partially paid session to collect payment.
              </CardContent>
            </Card>
          ) : (
            <Card className="border-gray-200">
              <CardHeader className="border-b border-gray-100 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>
                      Table {bill.session.tableNumber} · {bill.session.sessionCode}
                    </CardTitle>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {bill.session.guestName || "Walk-in Guest"}
                      {bill.session.guestPhone ? ` · ${bill.session.guestPhone}` : ""}
                    </p>
                  </div>
                  <Badge variant={bill.totals.outstandingMinor === 0 ? "success" : "warning"}>
                    {bill.session.status.replaceAll("_", " ")}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 p-5 text-xs">
                {/* Itemized Orders */}
                <div className="space-y-3">
                  {bill.orders.map((ord) => (
                    <div key={ord.id} className="rounded-xl bg-gray-50 p-3.5">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="font-mono font-bold text-gray-900">
                          {ord.orderNumber}
                        </span>
                        <span className="capitalize text-gray-500">
                          {ord.status.replaceAll("_", " ")}
                        </span>
                      </div>
                      <ul className="space-y-1">
                        {ord.items.map((it) => (
                          <li key={it.id} className="flex justify-between text-gray-700">
                            <span>
                              {it.quantity}× {it.dishName}
                              {it.variantName ? ` (${it.variantName})` : ""}
                            </span>
                            <span className="tabular-nums font-mono">
                              {formatMoney(it.lineTotalMinor, currency, countryCode)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div className="space-y-1.5 rounded-xl border border-gray-200 p-4">
                  <div className="flex justify-between text-gray-600">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-mono">
                      {formatMoney(bill.totals.subtotalMinor, currency, countryCode)}
                    </span>
                  </div>
                  {bill.totals.discountMinor > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount</span>
                      <span className="tabular-nums font-mono">
                        -{formatMoney(bill.totals.discountMinor, currency, countryCode)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-gray-600">
                    <span>Tax &amp; Service</span>
                    <span className="tabular-nums font-mono">
                      {formatMoney(
                        bill.totals.taxMinor + bill.totals.serviceChargeMinor,
                        currency,
                        countryCode
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-gray-200 pt-2 font-bold text-gray-900">
                    <span>Total Session Bill</span>
                    <span className="tabular-nums font-mono">
                      {formatMoney(bill.totals.totalBillMinor, currency, countryCode)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Previously Paid</span>
                    <span className="tabular-nums font-mono font-bold">
                      {formatMoney(bill.totals.previouslyPaidMinor, currency, countryCode)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-gray-200 pt-2 text-base font-extrabold text-[#d92323]">
                    <span>Remaining Balance</span>
                    <span className="tabular-nums font-mono">
                      {formatMoney(bill.totals.outstandingMinor, currency, countryCode)}
                    </span>
                  </div>
                </div>

                {/* Previous Partial Payments */}
                {bill.payments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-bold uppercase tracking-wider text-gray-400">
                      Recorded Payments
                    </p>
                    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
                      {bill.payments.map((p) => (
                        <li key={p.id} className="flex items-center justify-between px-3.5 py-2.5">
                          <div>
                            <p className="font-mono font-bold text-gray-900">
                              {p.receiptNumber || "Payment"}
                            </p>
                            <p className="text-[11px] capitalize text-gray-500">
                              {(p.paymentChannel || p.method).replaceAll("_", " ")} ·{" "}
                              {formatDateTime(p.createdAtIso)}
                            </p>
                          </div>
                          <span className="tabular-nums font-mono font-bold text-emerald-700">
                            {formatMoney(p.amountMinor, currency, countryCode)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Collect Payment Form */}
                {bill.totals.outstandingMinor > 0 && (
                  <form onSubmit={handleCollect} className="space-y-3 border-t border-gray-200 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-gray-700">Collect Amount ({currency})</label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setAmountMajor(
                              (Math.round(bill.totals.outstandingMinor / 2) / 100).toFixed(2)
                            )
                          }
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          50% Split
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAmountMajor((bill.totals.outstandingMinor / 100).toFixed(2))
                          }
                          className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          Full Balance
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={amountMajor}
                        onChange={(e) => setAmountMajor(e.target.value)}
                        className="h-10 rounded-xl border border-gray-200 px-3 font-mono text-sm font-bold"
                      />
                      <input
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="UPI Ref / Card Last 4 (Optional)"
                        className="h-10 rounded-xl border border-gray-200 px-3 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { id: "cash" as const, label: "Cash", icon: Banknote },
                        { id: "upi" as const, label: "UPI", icon: Smartphone },
                        { id: "card_online" as const, label: "Card POS", icon: CreditCard },
                        { id: "pay_at_counter" as const, label: "Counter", icon: Receipt },
                      ].map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setMethod(m.id)}
                            className={cn(
                              "flex h-10 items-center justify-center gap-1.5 rounded-xl border font-bold cursor-pointer",
                              method === m.id
                                ? "border-[#d92323] bg-red-50 text-[#d92323]"
                                : "border-gray-200 text-gray-700 hover:bg-gray-50"
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="submit"
                      disabled={collecting}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d92323] text-sm font-extrabold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {collecting ? "Recording Payment..." : "Collect & Issue Receipt"}
                    </button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
