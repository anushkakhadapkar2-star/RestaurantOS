"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Copy, Plus, QrCode, RefreshCw, RotateCw, Utensils, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import type { TableOperationalStatus, TableWithSessionDTO } from "@/modules/tables/service";
import { formatMoney } from "@/modules/tenancy/currency";

const TABLE_BADGE: Record<
  TableOperationalStatus,
  { label: string; variant: "success" | "warning" | "info" | "brand" | "danger" | "neutral" }
> = {
  available: { label: "Available", variant: "success" },
  occupied: { label: "Occupied", variant: "info" },
  order_placed: { label: "Order Placed", variant: "brand" },
  bill_requested: { label: "Bill Requested", variant: "warning" },
  payment_pending: { label: "Payment Pending", variant: "warning" },
  partially_paid: { label: "Partially Paid", variant: "info" },
  paid: { label: "Paid", variant: "success" },
  reserved: { label: "Reserved", variant: "neutral" },
};

export function AdminTablesView({
  initialTables,
  canWrite,
  customerUrl,
  currency,
  countryCode,
}: {
  initialTables: TableWithSessionDTO[];
  canWrite: boolean;
  customerUrl: string;
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [tables, setTables] = React.useState<TableWithSessionDTO[]>(initialTables);
  const [zoneFilter, setZoneFilter] = React.useState("all");
  const [modalOpen, setModalOpen] = React.useState(false);
  const [qrPreview, setQrPreview] = React.useState<TableWithSessionDTO | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const [tableNumber, setTableNumber] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [zone, setZone] = React.useState("Main Hall");
  const [capacity, setCapacity] = React.useState("4");
  const [saving, setSaving] = React.useState(false);

  const reload = React.useCallback(async (silent = true) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch("/api/v1/admin/tables", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setTables(data.tables ?? []);
      }
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  useRealtimeRoom({
    surface: "admin",
    room: { kind: "admin" },
    events: {
      "order:created": () => reload(true),
      "table:session_updated": () => reload(true),
      "table:bill_requested": () => reload(true),
      "table:payment_updated": () => reload(true),
      "table:settled_thank_you": () => reload(true),
    },
  });

  React.useEffect(() => {
    if (!modalOpen && !qrPreview) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setModalOpen(false);
        setQrPreview(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, qrPreview]);

  const zones = React.useMemo(
    () => Array.from(new Set(tables.map((t) => t.zone))).sort(),
    [tables]
  );

  const filtered = React.useMemo(() => {
    if (zoneFilter === "all") return tables;
    return tables.filter((t) => t.zone === zoneFilter);
  }, [tables, zoneFilter]);

  const getQrUrl = (t: TableWithSessionDTO) =>
    `${customerUrl}/menu?table=${encodeURIComponent(t.tableNumber)}&qr=${encodeURIComponent(t.qrToken)}`;

  const copyQrLink = async (t: TableWithSessionDTO) => {
    const url = getQrUrl(t);
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopiedId(t.id);
    setTimeout(() => setCopiedId(null), 1800);
    toast({ title: `Copied QR link for ${t.tableNumber}`, tone: "success" });
  };

  const patchTable = async (tableId: string, body: Record<string, unknown>, msg: string) => {
    setBusyId(tableId);
    try {
      const res = await fetch(`/api/v1/admin/tables/${tableId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Table update failed", description: data.error, tone: "error" });
        return;
      }
      await reload(true);
      toast({ title: msg, tone: "success" });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableNumber: tableNumber.trim().toUpperCase(),
          label: label.trim() || null,
          zone: zone.trim() || "Main Hall",
          capacity: Number(capacity) || 4,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Could not add table", description: data.error, tone: "error" });
        return;
      }
      await reload(true);
      setModalOpen(false);
      setTableNumber("");
      setLabel("");
      toast({ title: `Added table ${data.table.tableNumber}`, tone: "success" });
    } finally {
      setSaving(false);
    }
  };

  const billRequestedCount = tables.filter((t) => t.status === "bill_requested").length;
  const activeCount = tables.filter((t) => t.activeSession !== null).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Dining Floor &amp; QR Codes ({tables.length})
          </h2>
          <p className="text-xs text-gray-500">
            {activeCount} active table session{activeCount === 1 ? "" : "s"}
            {billRequestedCount > 0 ? ` · ${billRequestedCount} requesting final bill` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => reload(false)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden="true" />
            Refresh
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Table
            </button>
          )}
        </div>
      </div>

      {/* Zone Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setZoneFilter("all")}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer",
            zoneFilter === "all"
              ? "bg-[#d92323] text-white"
              : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
          )}
        >
          All Zones ({tables.length})
        </button>
        {zones.map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => setZoneFilter(z)}
            className={cn(
              "rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer",
              zoneFilter === z
                ? "bg-[#d92323] text-white"
                : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            {z}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((tbl) => {
          const meta = TABLE_BADGE[tbl.status] ?? TABLE_BADGE.available;
          const sess = tbl.activeSession;
          return (
            <Card
              key={tbl.id}
              className={cn(
                "border-gray-200 transition-shadow hover:shadow-md",
                tbl.status === "bill_requested" && "border-amber-400 ring-1 ring-amber-300",
                !tbl.isActive && "opacity-60"
              )}
            >
              <CardContent className="space-y-3.5 p-5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gray-900 font-mono text-xs font-extrabold text-white">
                        {tbl.tableNumber}
                      </span>
                      <div>
                        <p className="font-bold text-gray-900">
                          {tbl.label || tbl.tableNumber}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {tbl.zone} · {tbl.capacity} seats
                        </p>
                      </div>
                    </div>
                  </div>
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>

                {sess ? (
                  <div className="rounded-xl bg-gray-50 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-gray-900">
                        {sess.sessionCode}
                      </span>
                      <span className="text-[11px] text-gray-500">
                        {sess.ordersCount} order{sess.ordersCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-gray-600">
                      <span>Bill Total</span>
                      <span className="tabular-nums font-mono font-bold text-gray-900">
                        {formatMoney(sess.totalAmountMinor, currency, countryCode)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-gray-600">
                      <span>Outstanding</span>
                      <span className="tabular-nums font-mono font-bold text-[#d92323]">
                        {formatMoney(sess.outstandingMinor, currency, countryCode)}
                      </span>
                    </div>
                    <Link
                      href={`/pos?table=${tbl.id}`}
                      className="mt-1.5 inline-flex h-8 w-full items-center justify-center rounded-lg bg-[#d92323] font-bold text-white hover:bg-[#b91c1c]"
                    >
                      Open POS Bill
                    </Link>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-gray-200 p-3 text-center text-[11px] text-gray-500">
                    <Utensils className="mx-auto mb-1 h-4 w-4 text-gray-400" aria-hidden="true" />
                    No active dine-in session
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-3">
                  <button
                    type="button"
                    onClick={() => copyQrLink(tbl)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-gray-200 font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    {copiedId === tbl.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Copy QR URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrPreview(tbl)}
                    aria-label={`Inspect QR token for ${tbl.tableNumber}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === tbl.id}
                        onClick={() =>
                          patchTable(
                            tbl.id,
                            { status: tbl.status === "reserved" ? "available" : "reserved" },
                            `${tbl.tableNumber} marked ${tbl.status === "reserved" ? "available" : "reserved"}`
                          )
                        }
                        className="inline-flex h-8 items-center rounded-lg border border-gray-200 px-2.5 font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                      >
                        {tbl.status === "reserved" ? "Unreserve" : "Reserve"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === tbl.id}
                        onClick={() =>
                          patchTable(
                            tbl.id,
                            { rotateQr: true },
                            `Rotated QR token for ${tbl.tableNumber}`
                          )
                        }
                        title="Rotate QR token"
                        aria-label={`Rotate QR token for ${tbl.tableNumber}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer"
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add Table Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add dining table"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleCreateTable}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">Add Dining Table</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close add table modal"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Table Number *</label>
                <input
                  required
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  placeholder="T-06"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Capacity *</label>
                <input
                  required
                  type="number"
                  min="1"
                  max="40"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Display Label</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Garden Patio 6"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Zone *</label>
                <input
                  required
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  placeholder="Main Hall"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
              >
                {saving ? "Adding..." : "Create Table"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Token Modal */}
      {qrPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`QR details for ${qrPreview.tableNumber}`}
          onClick={() => setQrPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">
                Table {qrPreview.tableNumber} · QR Ordering Link
              </h2>
              <button
                type="button"
                onClick={() => setQrPreview(null)}
                aria-label="Close QR preview"
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="rounded-xl bg-gray-50 p-4 space-y-2">
              <p className="font-bold text-gray-700">Active QR Token</p>
              <p className="break-all font-mono text-xs font-semibold text-gray-900">
                {qrPreview.qrToken}
              </p>
              <p className="pt-2 font-bold text-gray-700">Customer Scan URL</p>
              <p className="break-all font-mono text-[11px] text-[#d92323]">
                {getQrUrl(qrPreview)}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => copyQrLink(qrPreview)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 font-bold text-white cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
