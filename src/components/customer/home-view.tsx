"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Clock,
  Flame,
  MapPin,
  Search,
  Sparkles,
  Tag,
  UtensilsCrossed,
} from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { cn } from "@/lib/utils";
import type { PublicDishDTO, PublicStorefrontDTO } from "@/modules/catalog/service";
import { getDishImage } from "@/modules/dashboard/food-catalog";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart, type FulfillmentMode } from "./cart-provider";
import { CustomizeDishModal } from "./customize-dish-modal";
import {
  DietaryToggleFilter,
  isDishVeg,
  matchesDietaryFilter,
} from "./dietary-toggle-filter";
import { DishCard } from "./dish-card";
import { HeroFoodRain } from "./hero-food-rain";

const MODE_LABELS: Record<FulfillmentMode, string> = {
  delivery: "Delivery",
  takeaway: "Takeaway",
  dine_in: "Dine-in",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function HomeView({ storefront }: { storefront: PublicStorefrontDTO }) {
  const router = useRouter();
  const { restaurant, settings, categories, dishes, offers, operatingHours } = storefront;
  const { mode, setMode, applyCoupon, subtotalMinor, items, dietaryFilter, setDietaryFilter } =
    useCart();

  const [mobileSearch, setMobileSearch] = React.useState("");
  const [customizingDish, setCustomizingDish] = React.useState<PublicDishDTO | null>(null);
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null);

  const { vegCount, nonVegCount } = React.useMemo(() => {
    let veg = 0;
    let nonVeg = 0;
    for (const d of dishes) {
      if (isDishVeg(d)) veg += 1;
      else nonVeg += 1;
    }
    return { vegCount: veg, nonVegCount: nonVeg };
  }, [dishes]);

  const dietMatchingDishes = React.useMemo(
    () => dishes.filter((d) => matchesDietaryFilter(d, dietaryFilter)),
    [dishes, dietaryFilter]
  );

  const featuredDishes = React.useMemo(() => {
    const featured = dietMatchingDishes.filter((d) => d.isFeatured && d.inStock);
    return (featured.length >= 4 ? featured : dietMatchingDishes.filter((d) => d.inStock)).slice(
      0,
      8
    );
  }, [dietMatchingDishes]);

  const popularDishes = React.useMemo(
    () => dietMatchingDishes.filter((d) => d.inStock).slice(0, 4),
    [dietMatchingDishes]
  );

  const categoryCards = React.useMemo(() => {
    return categories.map((cat) => {
      const catDishes = dietMatchingDishes.filter((d) => d.categoryId === cat.id);
      const fallbackDish = dishes.find((d) => d.categoryId === cat.id);
      const previewImg =
        catDishes[0]?.imageSrc ?? fallbackDish?.imageSrc ?? getDishImage(cat.slug, cat.name);
      return {
        ...cat,
        count: catDishes.length,
        previewImg,
      };
    });
  }, [categories, dietMatchingDishes, dishes]);

  const dietQuerySuffix = dietaryFilter === "all" ? "" : `diet=${dietaryFilter}`;
  const menuHref = dietQuerySuffix ? `/menu?${dietQuerySuffix}` : "/menu";

  const primaryOffer = offers[0] ?? null;

  const handleOfferClick = async (code: string) => {
    setCopiedCode(code);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    if (items.length > 0 && subtotalMinor > 0) {
      await applyCoupon(code);
    }
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="space-y-12 pb-8">
      {/* Full-Width Commercial Hero Banner */}
      <section className="relative w-full overflow-hidden bg-[#141416] text-white">
        <HeroFoodRain />
        <div className="relative z-10 mx-auto grid max-w-[1400px] items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:px-10 lg:py-14">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/30">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {restaurant.isOpenNow && settings.acceptingOrders
                  ? "Freshly Firing · Open Now"
                  : "Scheduled Pre-orders"}
              </span>
              {primaryOffer && (
                <button
                  type="button"
                  onClick={() => handleOfferClick(primaryOffer.code)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#ffbc0d] px-3 py-1 text-xs font-extrabold text-gray-950 transition-transform hover:scale-[1.02] cursor-pointer"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {copiedCode === primaryOffer.code
                    ? `Copied ${primaryOffer.code}!`
                    : `Use ${primaryOffer.code}`}
                </button>
              )}
            </div>

            <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl">
              Charcoal-kissed tandoor, slow-simmered curries &amp; royal dum biryani.
            </h1>

            <p className="animate-hero-up max-w-2xl text-sm leading-relaxed text-gray-300 sm:text-base [animation-delay:70ms]">
              {restaurant.description ??
                "Prepared fresh to order in our Indiranagar kitchen. Order online for hot doorstep delivery, express takeaway pickup, or table dining."}
            </p>

            <div className="animate-hero-up flex flex-wrap items-center gap-3 pt-1 [animation-delay:140ms]">
              <Link
                href={menuHref}
                className="group pressable inline-flex h-12 items-center gap-2 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white shadow-lg shadow-red-950/30 hover:bg-[#b91c1c] hover:shadow-[0_10px_28px_-6px_rgba(217,35,35,0.6)]"
              >
                Explore Full Menu
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
              </Link>
              <a
                href="#bestsellers"
                className="pressable inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-xs hover:bg-white/15"
              >
                Order Bestsellers
              </a>
            </div>

            <div className="animate-hero-up grid grid-cols-3 gap-4 border-t border-white/10 pt-5 sm:max-w-lg [animation-delay:210ms]">
              <div>
                <p className="text-lg font-extrabold text-white">
                  ~{settings.estimatedPrepMinutes} min
                </p>
                <p className="text-[11px] text-gray-400">Kitchen Prep Time</p>
              </div>
              <div>
                <p className="text-lg font-extrabold text-white">
                  {dishes.filter((d) => d.inStock).length} Dishes
                </p>
                <p className="text-[11px] text-gray-400">Available Today</p>
              </div>
              <div>
                <p className="text-lg font-extrabold text-white">
                  {settings.freeDeliveryThresholdMinor
                    ? formatMoney(
                        settings.freeDeliveryThresholdMinor,
                        restaurant.currency,
                        restaurant.countryCode
                      )
                    : "Fast"}
                </p>
                <p className="text-[11px] text-gray-400">
                  {settings.freeDeliveryThresholdMinor ? "Free Delivery Over" : "Express Dispatch"}
                </p>
              </div>
            </div>
          </div>

          <div className="animate-hero-image lg:col-span-5 [animation-delay:120ms]">
            <div className="group relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-white/15 shadow-2xl lg:aspect-[5/4]">
              <DishImage
                src="/images/hero-feast.jpg"
                alt="Ashish Kitchen Indian Feast"
                priority
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center gap-10">
                <span className="animate-steam h-16 w-8 rounded-full bg-white/30 blur-xl" style={{ "--steam-drift": "-10px", animationDelay: "0s" } as React.CSSProperties} />
                <span className="animate-steam h-20 w-10 rounded-full bg-amber-100/25 blur-xl" style={{ "--steam-drift": "12px", animationDelay: "1.2s" } as React.CSSProperties} />
                <span className="animate-steam h-14 w-7 rounded-full bg-white/25 blur-xl" style={{ "--steam-drift": "-6px", animationDelay: "2.3s" } as React.CSSProperties} />
              </div>
              <div className="animate-float-subtle absolute bottom-4 left-4 right-4 flex items-center justify-between rounded-xl border border-white/15 bg-black/65 px-4 py-3 backdrop-blur-md">
                <div>
                  <p className="text-xs font-bold text-white">
                    {restaurant.name} · {restaurant.city ?? "Bengaluru"}
                  </p>
                  <p className="text-[11px] text-gray-300">
                    100% live kitchen stock · Real-time order tracking
                  </p>
                </div>
                <span className="rounded-lg bg-[#ffbc0d] px-2.5 py-1 text-[11px] font-extrabold text-gray-950">
                  Fresh
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mobile Search & Fulfillment Mode Strip */}
      <div className="mx-auto max-w-[1400px] space-y-3 px-4 md:hidden">
        <div className="grid grid-cols-3 rounded-xl border border-gray-200 bg-white p-1">
          {settings.enabledOrderTypes.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-lg py-2 text-xs font-bold cursor-pointer",
                mode === m ? "bg-[#d92323] text-white" : "text-gray-600"
              )}
            >
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            router.push(
              mobileSearch.trim()
                ? `/menu?q=${encodeURIComponent(mobileSearch.trim())}`
                : "/menu"
            );
          }}
          className="relative"
        >
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
            aria-hidden="true"
          />
          <input
            value={mobileSearch}
            onChange={(e) => setMobileSearch(e.target.value)}
            placeholder="Search dishes, biryani, naan..."
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-20 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1.5 h-8 rounded-lg bg-[#d92323] px-3 text-xs font-bold text-white cursor-pointer"
          >
            Search
          </button>
        </form>
      </div>

      {/* Dietary Preference Toggle Bar */}
      <section className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10" aria-label="Dietary preference filter">
        <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider text-gray-900">
              Dietary Preference
            </p>
            <p className="mt-0.5 text-xs text-gray-500">
              {dietaryFilter === "veg"
                ? `Showing Vegetarian dishes (${vegCount} available in catalog)`
                : dietaryFilter === "non_veg"
                  ? `Showing Non-Vegetarian dishes (${nonVegCount} available in catalog)`
                  : `Toggle Veg or Non-Veg to filter categories and dishes (${dishes.length} total)`}
            </p>
          </div>
          <DietaryToggleFilter
            value={dietaryFilter}
            onChange={setDietaryFilter}
            vegCount={vegCount}
            nonVegCount={nonVegCount}
          />
        </div>
      </section>

      {/* Category Strip */}
      <section className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10" aria-label="Food categories">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
              Crafted Daily
            </p>
            <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-gray-900">
              Browse by Category
            </h2>
          </div>
          <Link
            href={menuHref}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#d92323] hover:underline"
          >
            Full Menu <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {categoryCards.map((cat) => (
            <Link
              key={cat.id}
              href={
                dietQuerySuffix
                  ? `/menu?category=${encodeURIComponent(cat.slug)}&${dietQuerySuffix}`
                  : `/menu?category=${encodeURIComponent(cat.slug)}`
              }
              className={cn(
                "group flex flex-col items-start gap-2.5 rounded-2xl border border-gray-200 bg-white p-2.5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-[#d92323]/40 hover:shadow-md sm:flex-row sm:items-center sm:gap-3 sm:p-3",
                cat.count === 0 && "opacity-65"
              )}
            >
              <div className="relative h-24 w-full shrink-0 overflow-hidden rounded-xl bg-gray-100 sm:h-14 sm:w-14">
                <DishImage
                  src={cat.previewImg}
                  alt={cat.name}
                  sizes="(max-width: 639px) 45vw, 56px"
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="min-w-0 w-full">
                <p className="line-clamp-2 text-xs font-bold leading-snug text-gray-900 group-hover:text-[#d92323] sm:line-clamp-1 sm:text-sm">
                  {cat.name}
                </p>
                <p className="mt-0.5 tabular-nums text-[11px] text-gray-500 sm:text-xs">
                  {cat.count}{" "}
                  {dietaryFilter === "veg"
                    ? "veg"
                    : dietaryFilter === "non_veg"
                      ? "non-veg"
                      : ""}{" "}
                  {cat.count === 1 ? "dish" : "dishes"}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured & Bestselling Dishes */}
      <section
        id="bestsellers"
        className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10"
        aria-label="Featured and Bestselling Dishes"
      >
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#d92323]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Customer Favorites
            </p>
            <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-gray-900">
              Featured &amp; Bestselling Dishes
            </h2>
          </div>
          <div className="flex items-center gap-3">
            {dietaryFilter !== "all" && (
              <button
                type="button"
                onClick={() => setDietaryFilter("all")}
                className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-xs font-bold text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                {dietaryFilter === "veg" ? "Veg Only" : "Non-Veg Only"} · Clear
              </button>
            )}
            <Link
              href={dietQuerySuffix ? `/menu?sort=featured&${dietQuerySuffix}` : "/menu?sort=featured"}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#d92323] hover:underline"
            >
              View All ({dietMatchingDishes.length}) <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {featuredDishes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white py-12 text-center">
            <p className="text-sm font-bold text-gray-900">
              No in-stock {dietaryFilter === "veg" ? "Vegetarian" : "Non-Vegetarian"} dishes right now
            </p>
            <button
              type="button"
              onClick={() => setDietaryFilter("all")}
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white cursor-pointer"
            >
              Show All Dishes
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {featuredDishes.map((dish) => (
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
      </section>

      {/* Special Offers Banner Strip */}
      {offers.length > 0 && (
        <section className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10" aria-label="Special Offers">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
              Active Deals
            </p>
            <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-gray-900">
              Special Offers &amp; Promo Codes
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {offers.map((offer) => {
              const label =
                offer.discountType === "percentage"
                  ? `${(offer.discountValue / 100).toFixed(0)}% OFF`
                  : `${formatMoney(offer.discountValue, restaurant.currency, restaurant.countryCode)} OFF`;

              return (
                <div
                  key={offer.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-red-50/40 p-5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-[#d92323] px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                        {offer.code}
                      </span>
                      <span className="rounded-full bg-[#ffbc0d] px-2.5 py-0.5 text-[11px] font-extrabold text-gray-950">
                        {label}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-gray-900">
                      {offer.description ?? `Save ${label} on your order`}
                    </p>
                    <p className="text-xs text-gray-500">
                      Minimum order{" "}
                      {formatMoney(offer.minOrderMinor, restaurant.currency, restaurant.countryCode)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOfferClick(offer.code)}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-gray-900 bg-gray-900 px-4 text-xs font-bold text-white transition-colors hover:bg-gray-800 cursor-pointer"
                  >
                    {copiedCode === offer.code ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Copied
                      </>
                    ) : items.length > 0 ? (
                      "Apply to Cart"
                    ) : (
                      "Copy Code"
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Chef's Popular Picks */}
      {popularDishes.length > 0 && (
        <section className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10" aria-label="Popular Dishes">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#d92323]">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Most Ordered
              </p>
              <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-gray-900">
                Popular Right Now
              </h2>
            </div>
            <Link
              href={menuHref}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#d92323] hover:underline"
            >
              Order Now <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {popularDishes.map((dish) => (
              <DishCard
                key={`pop-${dish.id}`}
                dish={dish}
                currency={restaurant.currency}
                countryCode={restaurant.countryCode}
                onQuickCustomize={(d) => setCustomizingDish(d)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Restaurant Information Strip */}
      <section className="border-y border-gray-200 bg-white">
        <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-3 lg:px-10">
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-[#d92323]">
              <UtensilsCrossed className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">
              Tandoor &amp; Slow-Cooked Craft
            </h3>
            <p className="text-xs leading-relaxed text-gray-600">
              Every dish is cooked fresh upon order confirmation with whole roasted spices,
              clay-oven breads, and customizable spice preferences.
            </p>
          </div>

          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">Service Hours</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-600">
              {operatingHours.length === 0 ? (
                <span>Daily 11:00 AM – 11:00 PM</span>
              ) : (
                operatingHours.slice(0, 7).map((h) => (
                  <div key={h.dayOfWeek} className="flex justify-between">
                    <span className="font-semibold text-gray-800">{DAY_NAMES[h.dayOfWeek]}</span>
                    <span>
                      {h.isClosed
                        ? "Closed"
                        : `${h.openTime.slice(0, 5)}–${h.closeTime.slice(0, 5)}`}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-extrabold text-gray-900">
              Location &amp; Direct Tracking
            </h3>
            <p className="text-xs leading-relaxed text-gray-600">
              {restaurant.addressLine1 ?? "12 MG Road, Indiranagar"},{" "}
              {restaurant.city ?? "Bengaluru"}, {restaurant.state ?? "Karnataka"}.{" "}
              Track every kitchen &amp; delivery stage live from order placement to doorstep handoff.
            </p>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#d92323] hover:underline"
            >
              Track an existing order →
            </Link>
          </div>
        </div>
      </section>

      <CustomizeDishModal
        dish={customizingDish}
        currency={restaurant.currency}
        countryCode={restaurant.countryCode}
        onClose={() => setCustomizingDish(null)}
      />
    </div>
  );
}
