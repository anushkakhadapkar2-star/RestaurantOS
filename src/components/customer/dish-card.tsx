"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Flame, Minus, Plus, SlidersHorizontal } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { cn } from "@/lib/utils";
import type { PublicDishDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";
import { DietaryMark, isDishVeg } from "./dietary-toggle-filter";

export function DishCard({
  dish,
  currency,
  countryCode,
  onQuickCustomize,
}: {
  dish: PublicDishDTO;
  currency: string;
  countryCode: string;
  onQuickCustomize?: (dish: PublicDishDTO) => void;
}) {
  const { addDish, decrementDish, getDishQuantity } = useCart();
  const qty = getDishQuantity(dish.id);
  const isVeg = isDishVeg(dish);
  const isLowStock =
    dish.inStock &&
    dish.trackInventory &&
    dish.stockQuantity !== null &&
    dish.stockQuantity <= (dish.lowStockThreshold ?? 5);
  const hasCustomizations =
    dish.variants.length > 0 || dish.modifierGroups.length > 0;

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border bg-white transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        dish.inStock
          ? "border-gray-200 hover:-translate-y-1 hover:border-gray-300 hover:shadow-[0_14px_30px_-12px_rgba(17,24,39,0.16)]"
          : "border-gray-200/80 opacity-85"
      )}
    >
      <Link
        href={`/dishes/${dish.slug}`}
        className="relative aspect-[4/3] w-full overflow-hidden bg-gray-100"
      >
        <DishImage
          src={dish.imageSrc}
          alt={dish.name}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className={cn(
            "object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]",
            dish.inStock ? "group-hover:scale-[1.06]" : "grayscale"
          )}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          {dish.isFeatured && dish.inStock && (
            <span className="rounded-full bg-[#ffbc0d] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-gray-950 shadow-xs">
              Bestseller
            </span>
          )}
          {isLowStock && (
            <span className="rounded-full bg-amber-950/85 px-2.5 py-0.5 text-[10px] font-semibold text-amber-100 backdrop-blur-xs">
              Only {dish.stockQuantity} left
            </span>
          )}
          {!dish.inStock && (
            <span className="rounded-full bg-gray-900/90 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
              Unavailable
            </span>
          )}
        </div>

        <span
          className="absolute right-3 top-3"
          title={isVeg ? "Vegetarian" : "Non-Vegetarian"}
        >
          <DietaryMark isVeg={isVeg} size="md" className="bg-white/95 shadow-xs" />
        </span>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <Link
              href={`/dishes/${dish.slug}`}
              className="line-clamp-1 text-base font-bold text-gray-900 transition-colors hover:text-[#d92323]"
            >
              {dish.name}
            </Link>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-gray-500">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {dish.prepMinutes}m
            </span>
          </div>

          <div className="mt-1 flex items-center gap-2 text-[11px] font-medium text-gray-500">
            <span>{dish.categoryName}</span>
            {dish.spiceLevel > 0 && (
              <span className="inline-flex items-center gap-0.5 text-amber-600">
                <Flame className="h-3 w-3" aria-hidden="true" />
                {dish.spiceLevel >= 3 ? "Spicy" : dish.spiceLevel === 2 ? "Medium" : "Mild"}
              </span>
            )}
          </div>

          {dish.description && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-gray-500">
              {dish.description}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="tabular-nums font-mono text-base font-extrabold text-gray-900">
                {formatMoney(dish.effectivePriceMinor, currency, countryCode)}
              </span>
              {dish.discountedPriceMinor !== null &&
                dish.discountedPriceMinor < dish.priceMinor && (
                  <span className="tabular-nums font-mono text-xs text-gray-400 line-through">
                    {formatMoney(dish.priceMinor, currency, countryCode)}
                  </span>
                )}
            </div>
            {hasCustomizations && (
              <button
                type="button"
                onClick={() => onQuickCustomize?.(dish)}
                className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-[#d92323] cursor-pointer"
              >
                <SlidersHorizontal className="h-2.5 w-2.5" aria-hidden="true" />
                Customizable
              </button>
            )}
          </div>

          {!dish.inStock ? (
            <span className="inline-flex h-10 items-center rounded-xl border border-gray-200 bg-gray-100 px-3.5 text-xs font-semibold text-gray-600">
              Out of Stock
            </span>
          ) : qty === 0 ? (
            <button
              type="button"
              onClick={() => addDish(dish)}
              className="pressable inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#d92323] bg-white px-4 text-xs font-bold text-[#d92323] hover:bg-[#d92323] hover:text-white cursor-pointer"
            >
              ADD <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <div className="animate-fade-in inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#d92323] px-1.5 text-white shadow-xs">
              <button
                type="button"
                onClick={() => decrementDish(dish.id)}
                aria-label={`Decrease ${dish.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors active:scale-95 hover:bg-white/20 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="tabular-nums min-w-5 text-center text-xs font-bold">
                {qty}
              </span>
              <button
                type="button"
                onClick={() => addDish(dish)}
                aria-label={`Increase ${dish.name}`}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors active:scale-95 hover:bg-white/20 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
