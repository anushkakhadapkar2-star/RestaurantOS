"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, X } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { PublicDishDTO, PublicStorefrontDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import type { DietaryFilter } from "./dietary-toggle-filter";

export type FulfillmentMode = "delivery" | "takeaway" | "dine_in";

export interface CartModifierSelection {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDeltaMinor: number;
}

export interface CartLineItem {
  key: string;
  dishId: string;
  categoryId?: string | null;
  slug: string;
  name: string;
  imageSrc: string;
  basePriceMinor: number;
  variantId: string | null;
  variantName: string | null;
  variantDeltaMinor: number;
  modifiers: CartModifierSelection[];
  specialInstructions: string;
  quantity: number;
}

export interface TableQrContext {
  tableNumber: string;
  qrToken?: string | null;
  diningTableId?: string | null;
}

export interface AppliedCouponState {
  code: string;
  description: string | null;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  discountMinor: number;
  minOrderMinor: number;
}

export interface SavedRecentOrderRef {
  orderNumber: string;
  trackingToken: string | null;
  totalMinor: number;
  status: string;
  createdAtIso: string;
}

interface CartContextValue {
  items: CartLineItem[];
  totalCount: number;
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  serviceChargeMinor: number;
  taxMinor: number;
  grandTotalMinor: number;
  mode: FulfillmentMode;
  setMode: (mode: FulfillmentMode) => void;
  appliedCoupon: AppliedCouponState | null;
  couponLoading: boolean;
  couponError: string | null;
  applyCoupon: (code: string, email?: string) => Promise<boolean>;
  removeCoupon: () => void;
  addDish: (
    dish: PublicDishDTO,
    opts?: {
      variantId?: string | null;
      modifierOptionIds?: string[];
      quantity?: number;
      specialInstructions?: string;
      openDrawer?: boolean;
    }
  ) => void;
  stepItem: (key: string, delta: number) => void;
  decrementDish: (dishId: string) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  getDishQuantity: (dishId: string) => number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  recentOrders: SavedRecentOrderRef[];
  saveRecentOrder: (ref: SavedRecentOrderRef) => void;
  tableContext: TableQrContext | null;
  setTableContext: (ctx: TableQrContext | null) => void;
  dietaryFilter: DietaryFilter;
  setDietaryFilter: (filter: DietaryFilter) => void;
}

const CartContext = React.createContext<CartContextValue | null>(null);

const CART_STORAGE_KEY = "ros_customer_cart_v1";
const ORDERS_STORAGE_KEY = "ros_customer_recent_orders_v1";
const TABLE_STORAGE_KEY = "ros_customer_table_v1";
const DIET_STORAGE_KEY = "ros_customer_diet_v1";

export function CartProvider({
  storefront,
  children,
}: {
  storefront: PublicStorefrontDTO;
  children: React.ReactNode;
}) {
  const { toast } = useToast();
  const { settings, restaurant } = storefront;

  const [items, setItems] = React.useState<CartLineItem[]>([]);
  const [mode, setModeState] = React.useState<FulfillmentMode>(
    settings.enabledOrderTypes.includes("delivery")
      ? "delivery"
      : settings.enabledOrderTypes[0] ?? "takeaway"
  );
  const [appliedCoupon, setAppliedCoupon] = React.useState<AppliedCouponState | null>(null);
  const [couponLoading, setCouponLoading] = React.useState(false);
  const [couponError, setCouponError] = React.useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [recentOrders, setRecentOrders] = React.useState<SavedRecentOrderRef[]>([]);
  const [tableContext, setTableContextState] = React.useState<TableQrContext | null>(null);
  const [dietaryFilter, setDietaryFilterState] = React.useState<DietaryFilter>("all");
  const [hydrated, setHydrated] = React.useState(false);

  const setDietaryFilter = React.useCallback((filter: DietaryFilter) => {
    setDietaryFilterState(filter);
    try {
      if (filter === "all") sessionStorage.removeItem(DIET_STORAGE_KEY);
      else sessionStorage.setItem(DIET_STORAGE_KEY, filter);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setTableContext = React.useCallback((ctx: TableQrContext | null) => {
    setTableContextState(ctx);
    try {
      if (ctx) localStorage.setItem(TABLE_STORAGE_KEY, JSON.stringify(ctx));
      else localStorage.removeItem(TABLE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Hydrate persisted cart, recent orders, and QR table context safely on client
  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const rawCart = localStorage.getItem(CART_STORAGE_KEY);
        if (rawCart) {
          const parsed = JSON.parse(rawCart) as {
            items?: CartLineItem[];
            mode?: FulfillmentMode;
            appliedCoupon?: AppliedCouponState | null;
          };
          if (Array.isArray(parsed.items)) setItems(parsed.items);
          if (parsed.mode && settings.enabledOrderTypes.includes(parsed.mode)) {
            setModeState(parsed.mode);
          }
          if (parsed.appliedCoupon) setAppliedCoupon(parsed.appliedCoupon);
        }
        const rawOrders = localStorage.getItem(ORDERS_STORAGE_KEY);
        if (rawOrders) {
          const parsedOrders = JSON.parse(rawOrders) as SavedRecentOrderRef[];
          if (Array.isArray(parsedOrders)) setRecentOrders(parsedOrders);
        }

        const params = new URLSearchParams(window.location.search);
        const urlTable = params.get("table")?.trim();
        const urlQr = params.get("qr")?.trim();
        if (urlTable) {
          const nextTable: TableQrContext = {
            tableNumber: urlTable.toUpperCase(),
            qrToken: urlQr || null,
          };
          setTableContextState(nextTable);
          localStorage.setItem(TABLE_STORAGE_KEY, JSON.stringify(nextTable));
          if (settings.enabledOrderTypes.includes("dine_in")) {
            setModeState("dine_in");
          }
        } else {
          const rawTable = localStorage.getItem(TABLE_STORAGE_KEY);
          if (rawTable) {
            const parsedTable = JSON.parse(rawTable) as TableQrContext;
            if (parsedTable?.tableNumber) setTableContextState(parsedTable);
          }
        }

        const urlDiet = params.get("diet");
        if (urlDiet === "veg" || urlDiet === "non_veg" || urlDiet === "all") {
          setDietaryFilterState(urlDiet);
        } else {
          const savedDiet = sessionStorage.getItem(DIET_STORAGE_KEY);
          if (savedDiet === "veg" || savedDiet === "non_veg") {
            setDietaryFilterState(savedDiet);
          }
        }
      } catch {
        // Ignore corrupt localStorage
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, [settings.enabledOrderTypes]);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({ items, mode, appliedCoupon })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [items, mode, appliedCoupon, hydrated]);

  const totalCount = React.useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const subtotalMinor = React.useMemo(
    () =>
      items.reduce((sum, item) => {
        const modSum = item.modifiers.reduce((m, opt) => m + opt.priceDeltaMinor, 0);
        return sum + (item.basePriceMinor + item.variantDeltaMinor + modSum) * item.quantity;
      }, 0),
    [items]
  );

  const appliedCouponCode = appliedCoupon?.code ?? null;
  const appliedCouponMin = appliedCoupon?.minOrderMinor ?? 0;

  // Re-validate coupon automatically when cart subtotal changes
  React.useEffect(() => {
    if (!appliedCouponCode) return;
    let cancelled = false;

    if (subtotalMinor <= 0 || subtotalMinor < appliedCouponMin) {
      Promise.resolve().then(() => {
        if (!cancelled) setAppliedCoupon(null);
      });
      return () => {
        cancelled = true;
      };
    }

    fetch("/api/v1/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: appliedCouponCode,
        subtotalMinor,
        items: items.map((item) => {
          const modSum = item.modifiers.reduce((m, opt) => m + opt.priceDeltaMinor, 0);
          return {
            dishId: item.dishId,
            categoryId: item.categoryId ?? null,
            lineTotalMinor:
              (item.basePriceMinor + item.variantDeltaMinor + modSum) * item.quantity,
          };
        }),
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && typeof data.discountMinor === "number") {
          setAppliedCoupon((prev) =>
            prev
              ? {
                  ...prev,
                  discountMinor: data.discountMinor,
                  description: data.description ?? prev.description,
                }
              : null
          );
        } else {
          setAppliedCoupon(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [subtotalMinor, items, appliedCouponCode, appliedCouponMin]);

  const discountMinor = appliedCoupon ? Math.min(appliedCoupon.discountMinor, subtotalMinor) : 0;

  React.useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const deliveryFeeMinor = React.useMemo(() => {
    if (mode !== "delivery" || totalCount === 0) return 0;
    if (
      settings.freeDeliveryThresholdMinor !== null &&
      subtotalMinor >= settings.freeDeliveryThresholdMinor
    ) {
      return 0;
    }
    return settings.deliveryFeeMinor;
  }, [mode, totalCount, subtotalMinor, settings.deliveryFeeMinor, settings.freeDeliveryThresholdMinor]);

  const taxableMinor = Math.max(0, subtotalMinor - discountMinor);
  const serviceChargeMinor = Math.round((taxableMinor * settings.serviceChargeBps) / 10000);
  const taxMinor = settings.taxInclusive
    ? 0
    : Math.round(((taxableMinor + serviceChargeMinor) * settings.taxRateBps) / 10000);
  const grandTotalMinor = Math.max(
    0,
    taxableMinor + serviceChargeMinor + taxMinor + deliveryFeeMinor
  );

  const setMode = React.useCallback((nextMode: FulfillmentMode) => {
    setModeState(nextMode);
  }, []);

  const addDish = React.useCallback(
    (
      dish: PublicDishDTO,
      opts?: {
        variantId?: string | null;
        modifierOptionIds?: string[];
        quantity?: number;
        specialInstructions?: string;
        openDrawer?: boolean;
      }
    ) => {
      if (!dish.inStock) {
        toast({
          title: `${dish.name} is currently unavailable`,
          tone: "error",
        });
        return;
      }

      const qtyToAdd = Math.max(1, opts?.quantity ?? 1);
      const selectedVariant =
        (opts?.variantId
          ? dish.variants.find((v) => v.id === opts.variantId)
          : dish.variants.find((v) => v.isDefault) ?? dish.variants[0]) ?? null;

      // Resolve selected modifiers, automatically picking a sensible default for required groups
      const selectedOptIds = new Set(opts?.modifierOptionIds ?? []);
      const resolvedModifiers: CartModifierSelection[] = [];

      for (const grp of dish.modifierGroups) {
        const pickedInGrp = grp.options.filter((o) => selectedOptIds.has(o.id));
        if (pickedInGrp.length > 0) {
          for (const opt of pickedInGrp) {
            resolvedModifiers.push({
              groupId: grp.id,
              groupName: grp.name,
              optionId: opt.id,
              optionName: opt.name,
              priceDeltaMinor: opt.priceDeltaMinor,
            });
          }
        } else if (grp.isRequired && grp.options.length > 0) {
          const defaultOpt =
            grp.options.find((o) => o.name.toLowerCase().includes("medium")) ??
            grp.options[0]!;
          resolvedModifiers.push({
            groupId: grp.id,
            groupName: grp.name,
            optionId: defaultOpt.id,
            optionName: defaultOpt.name,
            priceDeltaMinor: defaultOpt.priceDeltaMinor,
          });
        }
      }

      const modKey = resolvedModifiers
        .map((m) => m.optionId)
        .sort()
        .join(",");
      const notes = (opts?.specialInstructions ?? "").trim();
      const key = `${dish.id}__${selectedVariant?.id ?? "base"}__${modKey}__${notes}`;

      setItems((prev) => {
        const currentDishQty = prev
          .filter((i) => i.dishId === dish.id)
          .reduce((s, i) => s + i.quantity, 0);

        if (
          dish.trackInventory &&
          dish.stockQuantity !== null &&
          currentDishQty + qtyToAdd > dish.stockQuantity
        ) {
          toast({
            title: "Stock limit reached",
            description: `Only ${dish.stockQuantity} available for ${dish.name}.`,
            tone: "error",
          });
          return prev;
        }

        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) =>
            i.key === key ? { ...i, quantity: i.quantity + qtyToAdd } : i
          );
        }

        return [
          ...prev,
          {
            key,
            dishId: dish.id,
            categoryId: dish.categoryId,
            slug: dish.slug,
            name: dish.name,
            imageSrc: dish.imageSrc,
            basePriceMinor: dish.effectivePriceMinor,
            variantId: selectedVariant?.id ?? null,
            variantName: selectedVariant?.name ?? null,
            variantDeltaMinor: selectedVariant?.priceDeltaMinor ?? 0,
            modifiers: resolvedModifiers,
            specialInstructions: notes,
            quantity: qtyToAdd,
          },
        ];
      });

      toast({
        title: `Added ${dish.name}`,
        description: selectedVariant ? `${selectedVariant.name} · ×${qtyToAdd}` : `×${qtyToAdd} in your cart`,
        tone: "success",
      });

      if (opts?.openDrawer) {
        setDrawerOpen(true);
      }
    },
    [toast]
  );

  const stepItem = React.useCallback(
    (key: string, delta: number) => {
      setItems((prev) => {
        const target = prev.find((i) => i.key === key);
        if (!target) return prev;
        const nextQty = target.quantity + delta;
        if (nextQty <= 0) {
          return prev.filter((i) => i.key !== key);
        }
        const liveDish = storefront.dishes.find((d) => d.id === target.dishId);
        if (
          delta > 0 &&
          liveDish?.trackInventory &&
          liveDish.stockQuantity !== null
        ) {
          const otherQty = prev
            .filter((i) => i.dishId === target.dishId && i.key !== key)
            .reduce((s, i) => s + i.quantity, 0);
          if (otherQty + nextQty > liveDish.stockQuantity) {
            toast({
              title: "Stock limit reached",
              description: `Only ${liveDish.stockQuantity} available for ${liveDish.name}.`,
              tone: "error",
            });
            return prev;
          }
        }
        return prev.map((i) => (i.key === key ? { ...i, quantity: nextQty } : i));
      });
    },
    [storefront.dishes, toast]
  );

  const decrementDish = React.useCallback(
    (dishId: string) => {
      const match = items.find((i) => i.dishId === dishId);
      if (match) stepItem(match.key, -1);
    },
    [items, stepItem]
  );

  const removeItem = React.useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = React.useCallback(() => {
    setItems([]);
    setAppliedCoupon(null);
    setCouponError(null);
  }, []);

  const getDishQuantity = React.useCallback(
    (dishId: string) =>
      items
        .filter((i) => i.dishId === dishId)
        .reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const applyCoupon = React.useCallback(
    async (code: string, email?: string) => {
      const trimmed = code.trim().toUpperCase();
      if (!trimmed) {
        setCouponError("Enter a coupon code");
        return false;
      }
      setCouponLoading(true);
      setCouponError(null);
      try {
        const res = await fetch("/api/v1/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: trimmed,
            subtotalMinor,
            customerEmail: email || undefined,
            items: items.map((item) => {
              const modSum = item.modifiers.reduce((m, opt) => m + opt.priceDeltaMinor, 0);
              return {
                dishId: item.dishId,
                categoryId: item.categoryId ?? null,
                lineTotalMinor:
                  (item.basePriceMinor + item.variantDeltaMinor + modSum) * item.quantity,
              };
            }),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCouponError(data.error || "Invalid coupon code");
          toast({ title: "Coupon could not be applied", description: data.error, tone: "error" });
          return false;
        }
        setAppliedCoupon({
          code: data.code,
          description: data.description ?? null,
          discountType: data.discountType,
          discountValue: data.discountValue,
          discountMinor: data.discountMinor,
          minOrderMinor: data.minOrderMinor,
        });
        toast({
          title: `Coupon ${data.code} applied`,
          description: `You save ${formatMoney(data.discountMinor, restaurant.currency, restaurant.countryCode)}`,
          tone: "success",
        });
        return true;
      } catch {
        setCouponError("Unable to verify coupon right now");
        return false;
      } finally {
        setCouponLoading(false);
      }
    },
    [items, subtotalMinor, restaurant.currency, restaurant.countryCode, toast]
  );

  const removeCoupon = React.useCallback(() => {
    setAppliedCoupon(null);
    setCouponError(null);
  }, []);

  const saveRecentOrder = React.useCallback((ref: SavedRecentOrderRef) => {
    setRecentOrders((prev) => {
      const filtered = prev.filter((o) => o.orderNumber !== ref.orderNumber);
      const next = [ref, ...filtered].slice(0, 12);
      try {
        localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const [drawerCouponInput, setDrawerCouponInput] = React.useState("");

  React.useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    if (drawerOpen) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <CartContext.Provider
      value={{
        items,
        totalCount,
        subtotalMinor,
        discountMinor,
        deliveryFeeMinor,
        serviceChargeMinor,
        taxMinor,
        grandTotalMinor,
        mode,
        setMode,
        appliedCoupon,
        couponLoading,
        couponError,
        applyCoupon,
        removeCoupon,
        addDish,
        stepItem,
        decrementDish,
        removeItem,
        clearCart,
        getDishQuantity,
        drawerOpen,
        setDrawerOpen,
        recentOrders,
        saveRecentOrder,
        tableContext,
        setTableContext,
        dietaryFilter,
        setDietaryFilter,
      }}
    >
      {children}

      {/* Slide-Over Cart Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping Cart"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="animate-fade-in flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  Your Order Cart ({totalCount})
                </h2>
                <p className="text-xs text-gray-500 capitalize">
                  {restaurant.name} · {mode.replace("_", "-")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close cart drawer"
                className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5">
              {items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center py-12">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-[#d92323]">
                    <ShoppingBag className="h-8 w-8" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-sm font-bold text-gray-900">Your cart is empty</p>
                  <p className="mt-1 max-w-xs text-xs text-gray-500">
                    Explore our tandoori starters, curries, biryanis, and fresh breads to start ordering.
                  </p>
                  <Link
                    href="/menu"
                    onClick={() => setDrawerOpen(false)}
                    className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#d92323] px-5 text-xs font-bold text-white hover:bg-[#b91c1c]"
                  >
                    Browse Full Menu
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <ul className="divide-y divide-gray-100">
                    {items.map((item) => {
                      const modSum = item.modifiers.reduce((s, m) => s + m.priceDeltaMinor, 0);
                      const unitPrice = item.basePriceMinor + item.variantDeltaMinor + modSum;
                      return (
                        <li key={item.key} className="flex items-start gap-3 py-3">
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gray-100">
                            <DishImage
                              src={item.imageSrc}
                              alt={item.name}
                              sizes="56px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/dishes/${item.slug}`}
                              onClick={() => setDrawerOpen(false)}
                              className="block truncate text-sm font-bold text-gray-900 hover:text-[#d92323]"
                            >
                              {item.name}
                            </Link>
                            {(item.variantName || item.modifiers.length > 0) && (
                              <p className="mt-0.5 text-[11px] text-gray-500">
                                {[
                                  item.variantName,
                                  ...item.modifiers.map((m) => m.optionName),
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                            <p className="mt-1 tabular-nums font-mono text-xs font-semibold text-gray-900">
                              {formatMoney(
                                unitPrice * item.quantity,
                                restaurant.currency,
                                restaurant.countryCode
                              )}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => stepItem(item.key, -1)}
                                aria-label={`Decrease quantity of ${item.name}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-700 transition-colors hover:bg-gray-50 cursor-pointer"
                              >
                                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <span className="tabular-nums min-w-5 text-center text-xs font-bold">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => stepItem(item.key, 1)}
                                aria-label={`Increase quantity of ${item.name}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-700 transition-colors hover:bg-gray-50 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(item.key)}
                              aria-label={`Remove ${item.name}`}
                              className="inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Coupon Box */}
                  <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                    {appliedCoupon ? (
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {appliedCoupon.code} (-
                            {formatMoney(
                              discountMinor,
                              restaurant.currency,
                              restaurant.countryCode
                            )}
                            )
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={removeCoupon}
                          className="text-xs font-semibold text-gray-500 hover:text-gray-900 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const ok = await applyCoupon(drawerCouponInput);
                          if (ok) setDrawerCouponInput("");
                        }}
                        className="flex gap-2"
                      >
                        <input
                          value={drawerCouponInput}
                          onChange={(e) => setDrawerCouponInput(e.target.value)}
                          placeholder="Promo code (e.g. WELCOME10)"
                          className="h-9 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-xs uppercase placeholder:normal-case focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                        />
                        <button
                          type="submit"
                          disabled={couponLoading}
                          className="h-9 rounded-lg bg-gray-900 px-3 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50 cursor-pointer"
                        >
                          {couponLoading ? "..." : "Apply"}
                        </button>
                      </form>
                    )}
                    {couponError && (
                      <p className="mt-1.5 text-[11px] text-rose-600">{couponError}</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-gray-200 bg-gray-50 p-5 space-y-3">
                <div className="space-y-1.5 text-xs text-gray-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="tabular-nums font-mono font-medium text-gray-900">
                      {formatMoney(subtotalMinor, restaurant.currency, restaurant.countryCode)}
                    </span>
                  </div>
                  {discountMinor > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount ({appliedCoupon?.code})</span>
                      <span className="tabular-nums font-mono font-semibold">
                        -{formatMoney(discountMinor, restaurant.currency, restaurant.countryCode)}
                      </span>
                    </div>
                  )}
                  {mode === "delivery" && (
                    <div className="flex justify-between">
                      <span>Delivery Fee</span>
                      <span className="tabular-nums font-mono font-medium text-gray-900">
                        {deliveryFeeMinor === 0
                          ? "FREE"
                          : formatMoney(deliveryFeeMinor, restaurant.currency, restaurant.countryCode)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>GST ({(settings.taxRateBps / 100).toFixed(0)}%)</span>
                    <span className="tabular-nums font-mono font-medium text-gray-900">
                      {formatMoney(taxMinor, restaurant.currency, restaurant.countryCode)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-gray-200 pt-2 text-sm font-extrabold text-gray-900">
                    <span>Total Payable</span>
                    <span className="tabular-nums font-mono">
                      {formatMoney(grandTotalMinor, restaurant.currency, restaurant.countryCode)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/cart"
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      "inline-flex h-11 items-center justify-center rounded-xl border border-gray-300 bg-white text-xs font-bold text-gray-900 hover:bg-gray-100"
                    )}
                  >
                    View Full Cart
                  </Link>
                  <Link
                    href="/checkout"
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#d92323] text-xs font-bold text-white shadow-sm hover:bg-[#b91c1c]"
                  >
                    Checkout
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = React.useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
}
