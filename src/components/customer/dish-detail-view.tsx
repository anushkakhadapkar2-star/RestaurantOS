"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Clock, Flame, Minus, Plus, ShieldAlert } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { isDishVeg } from "@/lib/dietary";
import { cn } from "@/lib/utils";
import type { PublicDishDTO, PublicStorefrontDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

export function DishDetailView({
  storefront,
  dish,
}: {
  storefront: PublicStorefrontDTO;
  dish: PublicDishDTO;
}) {
  const { restaurant } = storefront;
  const { addDish } = useCart();

  const defaultVariant =
    dish.variants.find((v) => v.isDefault) ?? dish.variants[0] ?? null;

  const [variantId, setVariantId] = React.useState<string | null>(
    defaultVariant?.id ?? null
  );
  const [selectedMods, setSelectedMods] = React.useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    for (const grp of dish.modifierGroups) {
      if (grp.isRequired && grp.options.length > 0) {
        const def =
          grp.options.find((o) => o.name.toLowerCase().includes("medium")) ??
          grp.options[0]!;
        initial[grp.id] = [def.id];
      } else {
        initial[grp.id] = [];
      }
    }
    return initial;
  });
  const [qty, setQty] = React.useState(1);
  const [notes, setNotes] = React.useState("");

  const isVeg = isDishVeg(dish);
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
      if (maxSelect === 1) return { ...prev, [groupId]: [optionId] };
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
    <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10">
      <Link
        href="/menu"
        className="mb-6 inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[#d92323]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Menu
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Dish Photography */}
        <div className="lg:col-span-6">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm">
            <DishImage
              src={dish.imageSrc}
              alt={dish.name}
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className={cn("object-cover", !dish.inStock && "grayscale opacity-65")}
            />
            <div className="absolute left-4 top-4 flex items-center gap-2">
              {dish.isFeatured && (
                <span className="rounded-full bg-[#ffbc0d] px-3 py-1 text-xs font-extrabold text-gray-950 shadow">
                  Bestseller
                </span>
              )}
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border bg-white/95 px-3 py-1 text-xs font-bold shadow",
                  isVeg
                    ? "border-emerald-600 text-emerald-700"
                    : "border-[#d92323] text-[#d92323]"
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isVeg ? "bg-emerald-600" : "bg-[#d92323]"
                  )}
                />
                {isVeg ? "Pure Veg" : "Non-Veg"}
              </span>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-gray-200 bg-white p-3.5 text-center">
              <Clock className="mx-auto h-4 w-4 text-gray-500" aria-hidden="true" />
              <p className="mt-1 text-xs font-bold text-gray-900">{dish.prepMinutes} mins</p>
              <p className="text-[11px] text-gray-500">Prep Time</p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-3.5 text-center">
              <Flame className="mx-auto h-4 w-4 text-[#d92323]" aria-hidden="true" />
              <p className="mt-1 text-xs font-bold text-gray-900">
                Level {dish.spiceLevel}/5
              </p>
              <p className="text-[11px] text-gray-500">Spice Heat</p>
            </div>
            <div className="rounded-2xl border border-gray-200 bg-white p-3.5 text-center">
              <ShieldAlert className="mx-auto h-4 w-4 text-amber-600" aria-hidden="true" />
              <p className="mt-1 text-xs font-bold text-gray-900">
                {dish.trackInventory
                  ? dish.stockQuantity && dish.stockQuantity > 0
                    ? `${dish.stockQuantity} left`
                    : "Out of Stock"
                  : "Available"}
              </p>
              <p className="text-[11px] text-gray-500">Live Stock</p>
            </div>
          </div>
        </div>

        {/* Customization & Order Box */}
        <div className="space-y-6 rounded-3xl border border-gray-200 bg-white p-6 sm:p-8 lg:col-span-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
              {dish.categoryName}
            </p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900">
              {dish.name}
            </h1>
            <div className="mt-2 flex items-baseline gap-2.5">
              <p className="tabular-nums font-mono text-2xl font-extrabold text-gray-900">
                {formatMoney(unitPrice, restaurant.currency, restaurant.countryCode)}
              </p>
              {dish.discountedPriceMinor !== null &&
                dish.discountedPriceMinor < dish.priceMinor && (
                  <span className="tabular-nums font-mono text-sm text-gray-400 line-through">
                    {formatMoney(
                      dish.priceMinor + (activeVariant?.priceDeltaMinor ?? 0) + modDelta,
                      restaurant.currency,
                      restaurant.countryCode
                    )}
                  </span>
                )}
            </div>
            {dish.description && (
              <p className="mt-3 text-sm leading-relaxed text-gray-600">
                {dish.description}
              </p>
            )}

            {(dish.dietaryTags.length > 0 || dish.allergens.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {dish.dietaryTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-emerald-700"
                  >
                    {tag.replace("_", "-")}
                  </span>
                ))}
                {dish.allergens.map((alg) => (
                  <span
                    key={alg}
                    className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-amber-800"
                  >
                    Contains {alg.replace("_", " ")}
                  </span>
                ))}
              </div>
            )}
          </div>

          {dish.variants.length > 0 && (
            <div className="border-t border-gray-100 pt-5">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                Choose Portion / Variant
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {dish.variants.map((v) => {
                  const selected = variantId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVariantId(v.id)}
                      className={cn(
                        "flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold cursor-pointer",
                        selected
                          ? "border-[#d92323] bg-red-50 text-[#d92323]"
                          : "border-gray-200 text-gray-700 hover:bg-gray-50"
                      )}
                    >
                      <span>{v.name}</span>
                      <span className="tabular-nums font-mono">
                        {v.priceDeltaMinor > 0
                          ? `+${formatMoney(v.priceDeltaMinor, restaurant.currency, restaurant.countryCode)}`
                          : "Included"}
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
              <div key={grp.id} className="border-t border-gray-100 pt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    {grp.name}
                  </p>
                  <span className="text-[11px] font-medium text-gray-400">
                    {grp.isRequired ? "Required" : `Select up to ${grp.maxSelect}`}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {grp.options.map((opt) => {
                    const active = chosen.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(grp.id, opt.id, grp.maxSelect)}
                        className={cn(
                          "flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-bold cursor-pointer",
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
                            +{formatMoney(opt.priceDeltaMinor, restaurant.currency, restaurant.countryCode)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="border-t border-gray-100 pt-5">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-gray-500">
              Special Instructions (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={250}
              placeholder="Any dietary or spice notes for the chef..."
              className="w-full rounded-xl border border-gray-200 p-3 text-xs focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-gray-100 pt-5 sm:flex-row sm:items-center">
            <div className="inline-flex h-12 items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-3 sm:w-36">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="rounded-lg p-1.5 text-gray-700 hover:bg-white cursor-pointer"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="tabular-nums text-sm font-extrabold">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(20, q + 1))}
                aria-label="Increase quantity"
                className="rounded-lg p-1.5 text-gray-700 hover:bg-white cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              disabled={!dish.inStock}
              onClick={() =>
                addDish(dish, {
                  variantId,
                  modifierOptionIds: modIds,
                  quantity: qty,
                  specialInstructions: notes,
                  openDrawer: true,
                })
              }
              className="h-12 flex-1 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#b91c1c] disabled:bg-gray-300 cursor-pointer"
            >
              {dish.inStock
                ? `Add to Cart · ${formatMoney(unitPrice * qty, restaurant.currency, restaurant.countryCode)}`
                : "Currently Unavailable"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
