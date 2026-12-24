"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Clock,
  MapPin,
  Menu,
  PackageSearch,
  Phone,
  Search,
  ShoppingBag,
  User,
  X,
} from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { AiMenuAssistant } from "@/components/customer/ai-menu-assistant";
import { cn } from "@/lib/utils";
import type { PublicStorefrontDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { CartProvider, useCart, type FulfillmentMode } from "./cart-provider";
import { DietaryMark, isDishVeg } from "./dietary-toggle-filter";
import { TableSessionBar } from "./table-session-bar";

const MODE_LABELS: Record<FulfillmentMode, string> = {
  delivery: "Delivery",
  takeaway: "Takeaway",
  dine_in: "Dine-in",
};

interface CustomerShellUser {
  id: string;
  name: string;
  email: string;
}

function CustomerHeader({
  storefront,
  user,
}: {
  storefront: PublicStorefrontDTO;
  user: CustomerShellUser | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { restaurant, settings, dishes } = storefront;
  const { totalCount, grandTotalMinor, mode, setMode, setDrawerOpen } = useCart();

  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);
  const searchBoxRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSearchFocused(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const suggestions = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return dishes
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.categoryName.toLowerCase().includes(q) ||
          (d.description?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 6);
  }, [dishes, searchTerm]);

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/menu", label: "Menu" },
    { href: "/reserve", label: "Reserve" },
    { href: "/orders", label: "Track Order" },
  ];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    const q = searchTerm.trim();
    router.push(q ? `/menu?q=${encodeURIComponent(q)}` : "/menu");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200/90 bg-white/95 backdrop-blur-md">
      {/* Top Restaurant Announcement Strip */}
      <div className="border-b border-gray-100 bg-[#141416] text-gray-200">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-1.5 text-[11px] sm:px-6 lg:px-10">
          <div className="flex items-center gap-3 truncate">
            <span className="inline-flex items-center gap-1.5 font-medium text-white">
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  restaurant.isOpenNow && settings.acceptingOrders
                    ? "bg-emerald-400"
                    : "bg-amber-400"
                )}
              />
              {restaurant.isOpenNow && settings.acceptingOrders
                ? "Kitchen Open Now"
                : "Currently Paused"}
            </span>
            <span className="hidden text-gray-400 sm:inline">·</span>
            <span className="hidden items-center gap-1 text-gray-300 sm:inline-flex">
              <MapPin className="h-3 w-3 text-[#ffbc0d]" aria-hidden="true" />
              {restaurant.addressLine1 ?? "Indiranagar"}, {restaurant.city ?? "Bengaluru"}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-gray-300">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-[#ffbc0d]" aria-hidden="true" />
              ~{settings.estimatedPrepMinutes + (settings.kitchenBusyMode ? settings.busyExtraMinutes : 0)} mins prep
            </span>
            {settings.freeDeliveryThresholdMinor && (
              <span className="hidden font-semibold text-[#ffbc0d] md:inline">
                Free Delivery over{" "}
                {formatMoney(
                  settings.freeDeliveryThresholdMinor,
                  restaurant.currency,
                  restaurant.countryCode
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex items-center gap-4 lg:gap-6">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 text-gray-700 transition-colors hover:bg-gray-50 lg:hidden cursor-pointer"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <Image
              src="/images/ashish-kitchen-logo.png"
              alt={`${restaurant.name} logo`}
              width={96}
              height={96}
              unoptimized
              className="h-12 w-12 shrink-0 rounded-xl bg-black object-contain shadow-xs"
            />
            <div className="leading-tight">
              <span className="block text-base font-extrabold tracking-tight text-gray-900">
                {restaurant.name}
              </span>
              <span className="hidden text-[11px] font-medium text-gray-500 sm:block">
                Authentic Indian Kitchen
              </span>
            </div>
          </Link>

          <nav aria-label="Customer Navigation" className="hidden items-center gap-1 lg:flex">
            {navLinks.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors",
                    active
                      ? "bg-red-50 text-[#d92323]"
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Autocomplete Search Bar (Desktop) */}
        <div ref={searchBoxRef} className="relative hidden max-w-sm flex-1 md:block">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              value={searchTerm}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setSearchFocused(true);
              }}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={searchFocused && searchTerm.trim().length > 0}
              aria-controls="customer-search-suggestions"
              placeholder="Search dishes, biryani, paneer…"
              aria-label="Search menu dishes"
              className="h-10 w-full rounded-full border border-gray-200 bg-gray-50 pl-10 pr-4 text-xs text-gray-900 placeholder:text-gray-500 transition-colors focus:border-[#d92323] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#d92323]"
            />
          </form>

          {searchFocused && searchTerm.trim().length > 0 && (
            <div
              id="customer-search-suggestions"
              className="animate-fade-in overscroll-contain absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl"
            >
              {suggestions.length === 0 ? (
                <p className="p-4 text-center text-xs text-gray-500">
                  No dishes matching &ldquo;{searchTerm}&rdquo;
                </p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {suggestions.map((dish) => (
                    <li key={dish.id}>
                      <Link
                        href={`/dishes/${dish.slug}`}
                        onClick={() => setSearchFocused(false)}
                        className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-gray-50"
                      >
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                          <DishImage
                            src={dish.imageSrc}
                            alt={dish.name}
                            sizes="40px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <DietaryMark isVeg={isDishVeg(dish)} size="sm" />
                            <p className="truncate text-xs font-bold text-gray-900">
                              {dish.name}
                            </p>
                          </div>
                          <p className="text-[11px] text-gray-500">{dish.categoryName}</p>
                        </div>
                        <span className="tabular-nums font-mono text-xs font-bold text-gray-900">
                          {formatMoney(
                            dish.effectivePriceMinor,
                            restaurant.currency,
                            restaurant.countryCode
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                  <li>
                    <Link
                      href={`/menu?q=${encodeURIComponent(searchTerm.trim())}`}
                      onClick={() => setSearchFocused(false)}
                      className="block bg-gray-50 px-3.5 py-2.5 text-center text-xs font-bold text-[#d92323] hover:bg-gray-100"
                    >
                      View all results for &ldquo;{searchTerm.trim()}&rdquo; →
                    </Link>
                  </li>
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Right Actions: Fulfillment Mode, Account, Cart */}
        <div className="flex items-center gap-2">
          <div className="hidden items-center rounded-full bg-gray-100 p-1 xl:inline-flex">
            {settings.enabledOrderTypes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  router.push(`/menu?mode=${m}`);
                }}
                className={cn(
                  "pressable rounded-full px-3 py-1 text-xs font-semibold cursor-pointer",
                  mode === m
                    ? "bg-[#d92323] text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <Link
            href={user ? "/account" : "/login"}
            className="pressable inline-flex h-10 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 hover:text-gray-900"
          >
            <User className="h-3.5 w-3.5 text-gray-500" aria-hidden="true" />
            <span className="hidden sm:inline">
              {user ? user.name.split(" ")[0] : "Sign In"}
            </span>
          </Link>

          <button
            key={totalCount > 0 ? `cart-${totalCount}` : "cart-empty"}
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={`Open cart (${totalCount} items)`}
            className={cn(
              "pressable inline-flex h-10 items-center gap-2 rounded-full bg-[#d92323] px-4 text-xs font-bold text-white shadow-xs hover:bg-[#b91c1c] cursor-pointer",
              totalCount > 0 && "animate-cart-pop"
            )}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">
              {totalCount === 0
                ? "Cart"
                : `${totalCount} · ${formatMoney(
                    grandTotalMinor,
                    restaurant.currency,
                    restaurant.countryCode
                  )}`}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile menu"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="animate-drawer-left relative flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto overscroll-contain bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <span className="text-base font-extrabold text-gray-900">
                {restaurant.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close mobile menu"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-1">
              {[
                { href: "/", label: "Home" },
                { href: "/menu", label: "Browse Menu" },
                { href: "/cart", label: "Your Cart" },
                { href: "/orders", label: "Track Order" },
                { href: user ? "/account" : "/login", label: user ? "My Account" : "Sign In / Register" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "block rounded-xl px-3.5 py-2.5 text-sm font-semibold",
                    pathname === item.href
                      ? "bg-red-50 text-[#d92323]"
                      : "text-gray-700 hover:bg-gray-100"
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="mt-6 border-t border-gray-100 pt-4">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                Order Mode
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {settings.enabledOrderTypes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "rounded-xl py-2 text-xs font-semibold cursor-pointer",
                      mode === m
                        ? "bg-[#d92323] text-white"
                        : "border border-gray-200 text-gray-700"
                    )}
                  >
                    {MODE_LABELS[m]}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}

function FloatingBottomCartBar({
  currency,
  countryCode,
}: {
  currency: string;
  countryCode: string;
}) {
  const pathname = usePathname();
  const { totalCount, grandTotalMinor, mode, drawerOpen, setDrawerOpen } = useCart();

  if (totalCount === 0 || drawerOpen || pathname === "/cart" || pathname === "/checkout") {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-4 z-30 mx-auto max-w-lg px-4">
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="flex w-full items-center justify-between rounded-2xl bg-[#d92323] px-5 py-3.5 text-white shadow-xl transition-transform hover:scale-[1.01] cursor-pointer"
      >
        <div className="text-left">
          <p className="text-[11px] font-bold uppercase tracking-wide text-red-100">
            {totalCount} {totalCount === 1 ? "Item" : "Items"} · {MODE_LABELS[mode]}
          </p>
          <p className="tabular-nums text-base font-extrabold">
            {formatMoney(grandTotalMinor, currency, countryCode)}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#d92323]">
          View Cart →
        </span>
      </button>
    </div>
  );
}

export function CustomerShell({
  storefront,
  user,
  children,
}: {
  storefront: PublicStorefrontDTO;
  user: CustomerShellUser | null;
  children: React.ReactNode;
}) {
  const { restaurant, settings } = storefront;

  return (
    <CartProvider storefront={storefront}>
      <div className="flex min-h-dvh flex-col bg-[#fafaf9] text-gray-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-xl focus:bg-[#d92323] focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <CustomerHeader storefront={storefront} user={user} />
        <TableSessionBar
          currency={restaurant.currency}
          countryCode={restaurant.countryCode}
        />

        <main id="main-content" className="flex-1">
          {children}
        </main>

        <FloatingBottomCartBar
          currency={restaurant.currency}
          countryCode={restaurant.countryCode}
        />

        {/* Commercial Customer Footer (strictly zero admin links) */}
        <footer className="mt-16 border-t border-gray-200 bg-[#141416] text-gray-300">
          <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-4 pb-12 pt-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-10">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Image
                  src="/images/ashish-kitchen-logo.png"
                  alt={`${restaurant.name} logo`}
                  width={96}
                  height={96}
                  unoptimized
                  className="h-12 w-12 shrink-0 rounded-xl bg-black object-contain"
                />
                <span className="text-base font-extrabold text-white">
                  {restaurant.name}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-gray-400">
                {restaurant.description}
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <h3 className="font-bold uppercase tracking-wider text-white">Explore</h3>
              <ul className="space-y-2 text-gray-400">
                <li>
                  <Link href="/" className="hover:text-white">
                    Home
                  </Link>
                </li>
                <li>
                  <Link href="/menu" className="hover:text-white">
                    Browse Menu
                  </Link>
                </li>
                <li>
                  <Link href="/cart" className="hover:text-white">
                    Shopping Cart
                  </Link>
                </li>
                <li>
                  <Link href="/orders" className="inline-flex items-center gap-1.5 hover:text-white">
                    <PackageSearch className="h-3.5 w-3.5" aria-hidden="true" />
                    Track Order
                  </Link>
                </li>
                <li>
                  <Link href={user ? "/account" : "/login"} className="hover:text-white">
                    {user ? "My Account & Orders" : "Customer Sign In"}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <h3 className="font-bold uppercase tracking-wider text-white">
                Kitchen &amp; Ordering
              </h3>
              <ul className="space-y-2 text-gray-400">
                <li>Order Modes: {settings.enabledOrderTypes.map((t) => MODE_LABELS[t]).join(", ")}</li>
                <li>Prep Estimate: ~{settings.estimatedPrepMinutes} mins</li>
                <li>
                  GST:{" "}
                  {settings.taxInclusive
                    ? "Included in menu prices"
                    : `${(settings.taxRateBps / 100).toFixed(0)}% exclusive`}
                </li>
                <li>
                  Min Delivery:{" "}
                  {formatMoney(
                    settings.minDeliveryOrderMinor,
                    restaurant.currency,
                    restaurant.countryCode
                  )}
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 text-xs">
              <h3 className="font-bold uppercase tracking-wider text-white">Visit Us</h3>
              <p className="flex items-start gap-2 text-gray-400">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d92323]" aria-hidden="true" />
                <span>
                  {restaurant.addressLine1 ?? "12 MG Road, Indiranagar"},{" "}
                  {restaurant.city ?? "Bengaluru"}, {restaurant.state ?? "Karnataka"}{" "}
                  {restaurant.postalCode ?? ""}
                </span>
              </p>
              {restaurant.phone && (
                <p className="flex items-center gap-2 text-gray-400">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-[#ffbc0d]" aria-hidden="true" />
                  <span>{restaurant.phone}</span>
                </p>
              )}
              <p className="text-[11px] text-gray-500">
                Daily service · {restaurant.timezone}
              </p>
            </div>
          </div>

          <div className="border-t border-white/10 pb-20 sm:pb-0">
            <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-between gap-2 px-4 py-4 text-[11px] text-gray-400 sm:flex-row sm:px-6 lg:px-10">
              <p>
                © <span suppressHydrationWarning>{new Date().getFullYear()}</span> {restaurant.name}. Freshly prepared to order.
              </p>
              <p>Prices in {restaurant.currency} ({restaurant.countryCode})</p>
            </div>
          </div>
        </footer>
        <AiMenuAssistant restaurantName={restaurant.name} />
      </div>
    </CartProvider>
  );
}
