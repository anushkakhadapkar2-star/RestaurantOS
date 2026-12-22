"use client";

import * as React from "react";
import { Edit3, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatMoney } from "@/modules/tenancy/currency";

export interface AdminCouponDTO {
  id: string;
  code: string;
  description: string | null;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  maxTotalUses: number | null;
  usedCount: number;
  maxUsesPerCustomer: number;
  validFromIso: string;
  validUntilIso: string;
  applicableDishIds?: string[];
  applicableCategoryIds?: string[];
  isActive: boolean;
}

export function AdminCouponsView({
  initialCoupons,
  dishes = [],
  categories = [],
  currency,
  countryCode,
}: {
  initialCoupons: AdminCouponDTO[];
  dishes?: Array<{ id: string; name: string }>;
  categories?: Array<{ id: string; name: string }>;
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const [coupons, setCoupons] = React.useState<AdminCouponDTO[]>(initialCoupons);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [code, setCode] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [discountType, setDiscountType] = React.useState<"percentage" | "fixed_amount">("percentage");
  const [discountDisplay, setDiscountDisplay] = React.useState("10");
  const [minOrderMajor, setMinOrderMajor] = React.useState("250");
  const [maxDiscountMajor, setMaxDiscountMajor] = React.useState("150");
  const [maxTotalUses, setMaxTotalUses] = React.useState("");
  const [validFrom, setValidFrom] = React.useState("2026-01-01");
  const [validUntil, setValidUntil] = React.useState("2028-12-31");
  const [selectedDishIds, setSelectedDishIds] = React.useState<string[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = React.useState<string[]>([]);
  const [isActive, setIsActive] = React.useState(true);

  const reload = async () => {
    const res = await fetch("/api/v1/admin/coupons", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setCoupons(data.coupons ?? []);
    }
  };

  React.useEffect(() => {
    if (!modalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setModalOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const openCreate = () => {
    setEditingId(null);
    setCode("");
    setDescription("");
    setDiscountType("percentage");
    setDiscountDisplay("15");
    setMinOrderMajor("300");
    setMaxDiscountMajor("200");
    setMaxTotalUses("");
    setValidFrom("2026-01-01");
    setValidUntil("2028-12-31");
    setSelectedDishIds([]);
    setSelectedCategoryIds([]);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (c: AdminCouponDTO) => {
    setEditingId(c.id);
    setCode(c.code);
    setDescription(c.description ?? "");
    setDiscountType(c.discountType);
    setDiscountDisplay(String(c.discountValue / 100));
    setMinOrderMajor(String(c.minOrderMinor / 100));
    setMaxDiscountMajor(c.maxDiscountMinor ? String(c.maxDiscountMinor / 100) : "");
    setMaxTotalUses(c.maxTotalUses ? String(c.maxTotalUses) : "");
    setValidFrom(c.validFromIso.slice(0, 10));
    setValidUntil(c.validUntilIso.slice(0, 10));
    setSelectedDishIds(c.applicableDishIds ?? []);
    setSelectedCategoryIds(c.applicableCategoryIds ?? []);
    setIsActive(c.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        description: description.trim() || null,
        discountType,
        discountValue: Math.round(Number(discountDisplay) * 100),
        minOrderMinor: Math.round((Number(minOrderMajor) || 0) * 100),
        maxDiscountMinor: maxDiscountMajor.trim()
          ? Math.round(Number(maxDiscountMajor) * 100)
          : null,
        maxTotalUses: maxTotalUses.trim() ? Number(maxTotalUses) : null,
        validFrom: `${validFrom}T00:00:00Z`,
        validUntil: `${validUntil}T23:59:59Z`,
        applicableDishIds: selectedDishIds.length > 0 ? selectedDishIds : null,
        applicableCategoryIds: selectedCategoryIds.length > 0 ? selectedCategoryIds : null,
        isActive,
      };

      const res = await fetch(
        editingId ? `/api/v1/admin/coupons/${editingId}` : "/api/v1/admin/coupons",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Coupon save failed", description: data.error, tone: "error" });
        return;
      }
      await reload();
      setModalOpen(false);
      toast({
        title: editingId ? `Updated ${payload.code}` : `Created ${payload.code}`,
        tone: "success",
      });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (c: AdminCouponDTO) => {
    const res = await fetch(`/api/v1/admin/coupons/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    if (res.ok) {
      await reload();
      toast({
        title: `${c.code} ${!c.isActive ? "activated" : "paused"}`,
        tone: "info",
      });
    }
  };

  const handleDelete = async (c: AdminCouponDTO) => {
    if (!window.confirm(`Remove coupon "${c.code}"?`)) return;
    const res = await fetch(`/api/v1/admin/coupons/${c.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await reload();
      toast({ title: `Removed ${c.code}`, tone: "info" });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Promo Codes &amp; Discounts ({coupons.length})
          </h2>
          <p className="text-xs text-gray-500">
            Validated strictly on the server during cart checks and checkout.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Coupon
        </button>
      </div>

      <Card>
        <CardContent className="p-0">
          {coupons.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-500">
              No coupons configured yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Discount</th>
                    <th className="px-5 py-3">Min Order</th>
                    <th className="px-5 py-3">Uses</th>
                    <th className="px-5 py-3">Valid Until</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {coupons.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3.5">
                        <span className="font-mono text-xs font-extrabold text-gray-900">
                          {c.code}
                        </span>
                        {c.description && (
                          <p className="mt-0.5 text-gray-500">{c.description}</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-gray-900">
                        {c.discountType === "percentage"
                          ? `${(c.discountValue / 100).toFixed(0)}% off`
                          : formatMoney(c.discountValue, currency, countryCode)}
                        {c.maxDiscountMinor && (
                          <span className="block text-[11px] font-normal text-gray-500">
                            Max {formatMoney(c.maxDiscountMinor, currency, countryCode)}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums font-mono text-gray-600">
                        {formatMoney(c.minOrderMinor, currency, countryCode)}
                      </td>
                      <td className="px-5 py-3.5 tabular-nums font-mono text-gray-600">
                        {c.usedCount} / {c.maxTotalUses ?? "∞"}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-gray-500">
                        {c.validUntilIso.slice(0, 10)}
                      </td>
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => toggleActive(c)}
                          className="cursor-pointer"
                        >
                          <Badge variant={c.isActive ? "success" : "neutral"}>
                            {c.isActive ? "Active" : "Paused"}
                          </Badge>
                        </button>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={`Edit ${c.code}`}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-100 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            aria-label={`Delete ${c.code}`}
                            className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? "Edit Coupon" : "Create Coupon"}
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">
                {editingId ? "Edit Coupon" : "Create Coupon"}
              </h2>
              <button
                type="button"
                aria-label="Close coupon modal"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Code *</label>
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="SAVE20"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Type *</label>
                <select
                  value={discountType}
                  onChange={(e) =>
                    setDiscountType(e.target.value as "percentage" | "fixed_amount")
                  }
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 font-semibold"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed_amount">Fixed Amount ({currency})</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-gray-700">Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Weekend special offer"
                className="h-9 w-full rounded-xl border border-gray-200 px-3"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">
                  {discountType === "percentage" ? "Percent (%)" : `Amount (${currency})`}
                </label>
                <input
                  required
                  type="number"
                  step="1"
                  min="1"
                  value={discountDisplay}
                  onChange={(e) => setDiscountDisplay(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Min Order</label>
                <input
                  required
                  type="number"
                  min="0"
                  value={minOrderMajor}
                  onChange={(e) => setMinOrderMajor(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Max Cap</label>
                <input
                  type="number"
                  min="1"
                  value={maxDiscountMajor}
                  onChange={(e) => setMaxDiscountMajor(e.target.value)}
                  placeholder="Optional"
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block font-bold text-gray-700">Start Date</label>
                <input
                  required
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Expiry Date</label>
                <input
                  required
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="h-9 w-full rounded-xl border border-gray-200 px-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-gray-700">Max Uses</label>
                <input
                  type="number"
                  min="1"
                  value={maxTotalUses}
                  onChange={(e) => setMaxTotalUses(e.target.value)}
                  placeholder="Unlimited"
                  className="h-9 w-full rounded-xl border border-gray-200 px-3 font-mono"
                />
              </div>
            </div>

            {(categories.length > 0 || dishes.length > 0) && (
              <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
                <p className="font-bold text-gray-700">
                  Optional Scope (leave unchecked for all items)
                </p>
                {categories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((cat) => {
                      const active = selectedCategoryIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() =>
                            setSelectedCategoryIds((prev) =>
                              active ? prev.filter((x) => x !== cat.id) : [...prev, cat.id]
                            )
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                            active
                              ? "border-[#d92323] bg-red-50 text-[#d92323]"
                              : "border-gray-200 bg-white text-gray-700"
                          }`}
                        >
                          {cat.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {dishes.length > 0 && (
                  <div className="max-h-24 overflow-y-auto flex flex-wrap gap-1.5 pt-1">
                    {dishes.map((d) => {
                      const active = selectedDishIds.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            setSelectedDishIds((prev) =>
                              active ? prev.filter((x) => x !== d.id) : [...prev, d.id]
                            )
                          }
                          className={`rounded-lg border px-2 py-1 text-[11px] cursor-pointer ${
                            active
                              ? "border-[#d92323] bg-red-50 font-bold text-[#d92323]"
                              : "border-gray-200 bg-white text-gray-600"
                          }`}
                        >
                          {d.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 font-bold text-gray-800">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#d92323]"
              />
              Coupon Active
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 rounded-xl border border-gray-200 px-4 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 rounded-xl bg-[#d92323] px-5 font-bold text-white cursor-pointer"
              >
                {saving ? "Saving..." : editingId ? "Update Coupon" : "Create Coupon"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
