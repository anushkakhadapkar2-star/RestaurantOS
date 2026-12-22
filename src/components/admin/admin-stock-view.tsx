"use client";

import * as React from "react";
import { ArrowUpDown, Minus, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DishImage } from "@/components/ui/dish-image";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/date-format";
import type { InventoryItemDTO, InventoryMovementDTO } from "@/modules/inventory/service";

export function AdminStockView({
  initialItems,
  initialMovements,
}: {
  initialItems: InventoryItemDTO[];
  initialMovements: InventoryMovementDTO[];
}) {
  const { toast } = useToast();
  const [items, setItems] = React.useState<InventoryItemDTO[]>(initialItems);
  const [movements, setMovements] = React.useState<InventoryMovementDTO[]>(initialMovements);
  const [filter, setFilter] = React.useState<"all" | "low_stock" | "out_of_stock">("all");
  const [adjusting, setAdjusting] = React.useState<InventoryItemDTO | null>(null);
  const [qtyInput, setQtyInput] = React.useState("10");
  const [mode, setMode] = React.useState<"set" | "delta">("set");
  const [reason, setReason] = React.useState<"restock" | "manual_adjust" | "waste">("restock");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const reload = React.useCallback(async () => {
    const res = await fetch("/api/v1/admin/inventory", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
      setMovements(data.movements ?? []);
    }
  }, []);

  const submitAdjustment = async (
    dishId: string,
    payload: {
      mode: "set" | "delta";
      quantity: number;
      reason: "restock" | "manual_adjust" | "waste";
      note?: string;
    }
  ) => {
    setSaving(true);
    try {
      const res = await fetch("/api/v1/admin/inventory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Stock update failed", description: data.error, tone: "error" });
        return;
      }
      await reload();
      setAdjusting(null);
      toast({
        title: "Stock updated",
        description: `New balance: ${data.inventory.stockQuantity}`,
        tone: "success",
      });
    } finally {
      setSaving(false);
    }
  };

  const filtered = React.useMemo(() => {
    if (filter === "all") return items;
    return items.filter((i) => i.stockStatus === filter);
  }, [items, filter]);

  React.useEffect(() => {
    if (!adjusting) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAdjusting(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [adjusting]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all" as const, label: `All Dishes (${items.length})` },
            {
              id: "low_stock" as const,
              label: `Low Stock (${items.filter((i) => i.stockStatus === "low_stock").length})`,
            },
            {
              id: "out_of_stock" as const,
              label: `Out of Stock (${items.filter((i) => i.stockStatus === "out_of_stock").length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                filter === tab.id
                  ? "bg-[#d92323] text-white"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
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
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Stock
        </button>
      </div>

      {/* Stock Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  <th className="px-5 py-3">Dish</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Available Qty</th>
                  <th className="px-5 py-3">Threshold</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Quick Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((item) => (
                  <tr key={item.dishId} className="hover:bg-gray-50">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                          <DishImage
                            src={item.imageSrc}
                            alt={item.name}
                            sizes="40px"
                            className="object-cover"
                          />
                        </div>
                        <span className="font-bold text-gray-900">{item.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-gray-600">{item.categoryName}</td>
                    <td className="px-5 py-3.5 tabular-nums font-mono text-sm font-extrabold text-gray-900">
                      {item.trackInventory ? item.stockQuantity : "∞"}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums font-mono text-gray-500">
                      {item.lowStockThreshold}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        variant={
                          item.stockStatus === "in_stock"
                            ? "success"
                            : item.stockStatus === "low_stock"
                              ? "warning"
                              : item.stockStatus === "out_of_stock"
                                ? "danger"
                                : "neutral"
                        }
                      >
                        {item.stockStatus.replaceAll("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            submitAdjustment(item.dishId, {
                              mode: "delta",
                              quantity: -1,
                              reason: "manual_adjust",
                              note: "Quick -1 decrement",
                            })
                          }
                          aria-label={`Decrease stock for ${item.name}`}
                          className="rounded-lg border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-100 cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            submitAdjustment(item.dishId, {
                              mode: "delta",
                              quantity: 5,
                              reason: "restock",
                              note: "Quick +5 restock",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />5
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjusting(item);
                            setMode("set");
                            setQtyInput(String(item.stockQuantity));
                            setReason("restock");
                            setNote("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-gray-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-gray-800 cursor-pointer"
                        >
                          <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                          Adjust
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Stock Adjustment History */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Stock Movements</CardTitle>
        </CardHeader>
        <CardContent>
          {movements.length === 0 ? (
            <p className="py-6 text-center text-xs text-gray-500">
              No stock movements logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="py-2 pr-4">Dish</th>
                    <th className="py-2 pr-4">Change</th>
                    <th className="py-2 pr-4">Balance</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2 pr-4">Note</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-bold text-gray-900">{m.dishName}</td>
                      <td
                        className={`py-2.5 pr-4 tabular-nums font-mono font-bold ${
                          m.delta >= 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {m.delta >= 0 ? `+${m.delta}` : m.delta}
                      </td>
                      <td className="py-2.5 pr-4 tabular-nums font-mono">{m.balanceAfter}</td>
                      <td className="py-2.5 pr-4 capitalize text-gray-600">
                        {m.reason.replace("_", " ")}
                      </td>
                      <td className="py-2.5 pr-4 text-gray-500">{m.note ?? "—"}</td>
                      <td className="py-2.5 text-right font-mono text-[11px] text-gray-400">
                        {formatDateTime(m.createdAtIso)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Adjust Stock Modal */}
      {adjusting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Update Stock for ${adjusting.name}`}
          onClick={() => setAdjusting(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAdjustment(adjusting.dishId, {
                mode,
                quantity: Number(qtyInput) || 0,
                reason,
                note: note.trim() || undefined,
              });
            }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <h2 className="text-base font-extrabold text-gray-900">
              Update Stock · {adjusting.name}
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("set")}
                className={`rounded-xl border py-2 font-bold cursor-pointer ${
                  mode === "set" ? "border-[#d92323] bg-red-50 text-[#d92323]" : "border-gray-200"
                }`}
              >
                Set Exact Qty
              </button>
              <button
                type="button"
                onClick={() => setMode("delta")}
                className={`rounded-xl border py-2 font-bold cursor-pointer ${
                  mode === "delta" ? "border-[#d92323] bg-red-50 text-[#d92323]" : "border-gray-200"
                }`}
              >
                Add / Subtract (+/-)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Quantity</label>
                <input
                  required
                  type="number"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Reason</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as typeof reason)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                >
                  <option value="restock">Restock</option>
                  <option value="manual_adjust">Manual Adjust</option>
                  <option value="waste">Waste / Spoilage</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-gray-700">Note (Optional)</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Morning prep batch"
                className="h-10 w-full rounded-xl border border-gray-200 px-3"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjusting(null)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                {saving ? "Updating..." : "Apply Stock Update"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
