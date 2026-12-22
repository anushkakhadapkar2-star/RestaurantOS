"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PublicDishDTO, PublicStorefrontDTO } from "@/modules/catalog/service";
import { useCart } from "./cart-provider";
import { CustomizeDishModal } from "./customize-dish-modal";
import {
  DietaryToggleFilter,
  isDishVeg,
  matchesDietaryFilter,
  type DietaryFilter,
} from "./dietary-toggle-filter";
import { DishCard } from "./dish-card";

type SortMode = "featured" | "price_asc" | "price_desc" | "prep_asc";

function MenuViewInner({
  storefront,
  initialCategory,
  initialQuery,
  initialSort,
  initialDiet,
}: {
  storefront: PublicStorefrontDTO;
  initialCategory: string;
  initialQuery: string;
  initialSort: SortMode;
  initialDiet: DietaryFilter | null;
}) {
  const { restaurant, categories, dishes } = storefront;
  const { dietaryFilter, setDietaryFilter } = useCart();

  React.useEffect(() => {
    if (initialDiet) {
      setDietaryFilter(initialDiet);
    }
  }, [initialDiet, setDietaryFilter]);

  const [selectedCategory, setSelectedCategory] = React.useState(initialCategory);
  const [searchQuery, setSearchQuery] = React.useState(initialQuery);
  const [onlyAvailable, setOnlyAvailable] = React.useState(true);
  const [sortBy, setSortBy] = React.useState<SortMode>(initialSort);
  const [customizingDish, setCustomizingDish] = React.useState<PublicDishDTO | null>(null);

  const preDietDishes = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dishes.filter((d) => {
      if (selectedCategory !== "all" && d.categorySlug !== selectedCategory) return false;
      if (onlyAvailable && !d.inStock) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.categoryName.toLowerCase().includes(q) ||
        (d.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [dishes, selectedCategory, onlyAvailable, searchQuery]);

  const { vegCount, nonVegCount } = React.useMemo(() => {
    let veg = 0;
    let nonVeg = 0;
    for (const d of preDietDishes) {
      if (isDishVeg(d)) veg += 1;
      else nonVeg += 1;
    }
    return { vegCount: veg, nonVegCount: nonVeg };
  }, [preDietDishes]);

  const filteredDishes = React.useMemo(() => {
    const list = preDietDishes.filter((d) => matchesDietaryFilter(d, dietaryFilter));

    return [...list].sort((a, b) => {
      if (sortBy === "price_asc") return a.effectivePriceMinor - b.effectivePriceMinor;
      if (sortBy === "price_desc") return b.effectivePriceMinor - a.effectivePriceMinor;
      if (sortBy === "prep_asc") return a.prepMinutes - b.prepMinutes;
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return a.sortOrder - b.sortOrder;
    });
  }, [preDietDishes, dietaryFilter, sortBy]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-4 border-b border-gray-200 pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
            {restaurant.name} Menu
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900">
            Browse All Dishes
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Live kitchen inventory · Only available dishes can be ordered.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1 sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter dishes by name..."
              aria-label="Filter dishes"
              className="h-10 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-8 text-xs text-gray-900 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Sort dishes"
            className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
          >
            <option value="featured">Sort: Featured</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="prep_asc">Fastest Prep Time</option>
          </select>
        </div>
      </div>

      {/* Category & Dietary Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "pressable rounded-full px-4 py-2 text-xs font-bold cursor-pointer",
              selectedCategory === "all"
                ? "bg-[#d92323] text-white shadow-xs"
                : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            All Categories ({dishes.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={cn(
                "pressable rounded-full px-4 py-2 text-xs font-bold cursor-pointer",
                selectedCategory === cat.slug
                  ? "bg-[#d92323] text-white shadow-xs"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DietaryToggleFilter
            value={dietaryFilter}
            onChange={setDietaryFilter}
            vegCount={vegCount}
            nonVegCount={nonVegCount}
          />

          <button
            type="button"
            onClick={() => setOnlyAvailable((v) => !v)}
            className={cn(
              "inline-flex h-10 touch-manipulation items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d92323]",
              onlyAvailable
                ? "border-gray-900 bg-gray-900 text-white"
                : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {onlyAvailable ? "Available Only" : "Including Out of Stock"}
          </button>
        </div>
      </div>

      {/* Dish Grid */}
      {filteredDishes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white py-16 text-center">
          <p className="text-base font-bold text-gray-900">No matching dishes found</p>
          <p className="mt-1 text-xs text-gray-500">
            Try clearing your search or showing unavailable items.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("all");
              setSearchQuery("");
              setDietaryFilter("all");
              setOnlyAvailable(false);
            }}
            className="mt-4 inline-flex h-9 items-center rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredDishes.map((dish) => (
            <DishCard
              key={dish.id}
              dish={dish}
              currency={restaurant.currency}
              countryCode={restaurant.countryCode}
              onQuickCustomize={(d) => setCustomizingDish(d)}
            />
          ))}
        </div>
      )}

      <CustomizeDishModal
        dish={customizingDish}
        currency={restaurant.currency}
        countryCode={restaurant.countryCode}
        onClose={() => setCustomizingDish(null)}
      />
    </div>
  );
}

export function MenuView({ storefront }: { storefront: PublicStorefrontDTO }) {
  const searchParams = useSearchParams();
  const key = searchParams.toString();
  const rawDiet = searchParams.get("diet");
  const initialDiet: DietaryFilter | null =
    rawDiet === "veg" || rawDiet === "non_veg" || rawDiet === "all" ? rawDiet : null;
  return (
    <MenuViewInner
      key={key}
      storefront={storefront}
      initialCategory={searchParams.get("category") ?? "all"}
      initialQuery={searchParams.get("q") ?? ""}
      initialSort={(searchParams.get("sort") as SortMode) ?? "featured"}
      initialDiet={initialDiet}
    />
  );
}
