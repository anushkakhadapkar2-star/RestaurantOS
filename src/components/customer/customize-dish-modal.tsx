"use client";

import * as React from "react";
import { Check, Flame, Minus, Plus, X } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { cn } from "@/lib/utils";
import type { PublicDishDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

function CustomizeDishModalContent({
  dish,
  currency,
  countryCode,
  onClose,
}: {
  dish: PublicDishDTO;
  currency: string;
  countryCode: string;
  onClose: () => void;
}) {
  const { addDish } = useCart();
  const [variantId, setVariantId] = React.useState<string | null>(
    () => (dish.variants.find((v) => v.isDefault) ?? dish.variants[0])?.id ?? null
  );
  const [selectedMods, setSelectedMods] = React.useState<Record<string, string[]>>(() => {
    const defaults: Record<string, string[]> = {};
    for (const grp of dish.modifierGroups) {
      if (grp.isRequired && grp.options.length > 0) {
        const defOpt =
          grp.options.find((o) => o.name.toLowerCase().includes("medium")) ??
          grp.options[0]!;
        defaults[grp.id] = [defOpt.id];
      } else {
        defaults[grp.id] = [];
      }
    }
    return defaults;
  });
  const [notes, setNotes] = React.useState("");
  const [qty, setQty] = React.useState(1);

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const activeVariant = dish.variants.find((v) => v.id === variantId) ?? null;
  const modIds = Object.values(selectedMods).flat();
  const modDelta = dish.modifierGroups
    .flatMap((g) => g.options)
    .filter((o) => modIds.includes(o.id))
    .reduce((sum, o) => sum + o.priceDeltaMinor, 0);
  const unitPrice = dish.effectivePriceMinor + (activeVariant?.priceDeltaMinor ?? 0) + modDelta;

  const toggleOption = (groupId: string, optionId: string, maxSelect: number) => {
    setSelectedMods((prev) => {
      const current = prev[groupId] ?? [];
      if (maxSelect === 1) {
        return { ...prev, [groupId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
      }
      if (current.length >= maxSelect) {
        return { ...prev, [groupId]: [...current.slice(1), optionId] };
      }
      return { ...prev, [groupId]: [...current, optionId] };
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${dish.name}`}
      onClick={onClose}
    >
      <div
        className="animate-fade-in flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-48 w-full shrink-0 bg-gray-100">
          <DishImage
            src={dish.imageSrc}
            alt={dish.name}
            sizes="512px"
            className="object-cover"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute right-3 top-3 rounded-full bg-white/95 p-1.5 text-gray-700 shadow hover:bg-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">{dish.name}</h2>
            {dish.description && (
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                {dish.description}
              </p>
            )}
          </div>

          {dish.variants.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500">
                Portion / Size
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {dish.variants.map((v) => {
                  const selected = variantId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVariantId(v.id)}
                      className={cn(
                        "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold cursor-pointer",
                        selected
                          ? "border-[#d92323] bg-red-50 text-[#d92323]"
                          : "border-gray-200 text-gray-700 hover:bg-gray-50"
                      )}
                    >
                      <span>{v.name}</span>
                      <span className="tabular-nums font-mono">
                        {v.priceDeltaMinor > 0
                          ? `+${formatMoney(v.priceDeltaMinor, currency, countryCode)}`
                          : "Base"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {dish.modifierGroups.map((grp) => {
            const chosen = selectedMods[grp.id] ?? [];
            return (
              <div key={grp.id}>
                <div className="mb-2 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                    {grp.name.toLowerCase().includes("spice") && (
                      <Flame className="h-3.5 w-3.5 text-[#d92323]" aria-hidden="true" />
                    )}
                    {grp.name}
                  </p>
                  <span className="text-[11px] font-medium text-gray-400">
                    {grp.isRequired ? "Required" : `Up to ${grp.maxSelect}`}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {grp.options.map((opt) => {
                    const active = chosen.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(grp.id, opt.id, grp.maxSelect)}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold cursor-pointer",
                          active
                            ? "border-[#d92323] bg-red-50 text-[#d92323]"
                            : "border-gray-200 text-gray-700 hover:bg-gray-50"
                        )}
                      >
                        <span className="flex items-center gap-1.5">
                          {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {opt.name}
                        </span>
                        {opt.priceDeltaMinor > 0 && (
                          <span className="tabular-nums font-mono">
                            +{formatMoney(opt.priceDeltaMinor, currency, countryCode)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-gray-500">
              Kitchen Note (Optional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={240}
              placeholder="e.g. Less oil, extra crispy..."
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-gray-200 bg-gray-50 p-4">
          <div className="inline-flex h-11 items-center gap-2 rounded-xl border border-gray-200 bg-white px-2">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="rounded-lg p-1.5 text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="tabular-nums min-w-5 text-center text-xs font-bold">{qty}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="rounded-lg p-1.5 text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            disabled={!dish.inStock}
            onClick={() => {
              addDish(dish, {
                variantId,
                modifierOptionIds: modIds,
                quantity: qty,
                specialInstructions: notes,
              });
              onClose();
            }}
            className="h-11 flex-1 rounded-xl bg-[#d92323] px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#b91c1c] disabled:bg-gray-300 cursor-pointer"
          >
            {dish.inStock
              ? `Add to Cart · ${formatMoney(unitPrice * qty, currency, countryCode)}`
              : "Currently Unavailable"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CustomizeDishModal({
  dish,
  currency,
  countryCode,
  onClose,
}: {
  dish: PublicDishDTO | null;
  currency: string;
  countryCode: string;
  onClose: () => void;
}) {
  if (!dish) return null;
  return (
    <CustomizeDishModalContent
      key={dish.id}
      dish={dish}
      currency={currency}
      countryCode={countryCode}
      onClose={onClose}
    />
  );
}
