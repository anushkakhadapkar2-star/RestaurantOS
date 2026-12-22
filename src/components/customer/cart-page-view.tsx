"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2 } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import type { PublicStorefrontDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

export function CartPageView({ storefront }: { storefront: PublicStorefrontDTO }) {
  const { restaurant, settings, offers } = storefront;
  const {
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
    stepItem,
    removeItem,
    clearCart,
  } = useCart();

  const [codeInput, setCodeInput] = React.useState("");

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-lg rounded-3xl border border-gray-200 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-[#d92323]">
            <ShoppingBag className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold text-gray-900">Your cart is empty</h1>
          <p className="mt-2 text-sm text-gray-500">
            Browse our menu and add dishes to review your pricing, apply coupons, and place an order.
          </p>
          <Link
            href="/menu"
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white hover:bg-[#b91c1c]"
          >
            Browse Menu
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const freeThreshold = settings.freeDeliveryThresholdMinor;
  const toFreeDelivery =
    freeThreshold !== null && mode === "delivery" && subtotalMinor < freeThreshold
      ? freeThreshold - subtotalMinor
      : 0;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">
            Shopping Cart ({totalCount})
          </h1>
          <p className="text-sm text-gray-500">
            Review items, apply discount coupons, and continue to checkout.
          </p>
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="text-xs font-semibold text-gray-500 hover:text-rose-600 cursor-pointer"
        >
          Clear Cart
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Cart Items */}
        <div className="space-y-4 lg:col-span-8">
          {toFreeDelivery > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-xs font-semibold text-amber-900">
              Add{" "}
              <span className="font-mono font-bold">
                {formatMoney(toFreeDelivery, restaurant.currency, restaurant.countryCode)}
              </span>{" "}
              more to unlock FREE doorstep delivery!
            </div>
          )}

          <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
            {items.map((item) => {
              const modSum = item.modifiers.reduce((s, m) => s + m.priceDeltaMinor, 0);
              const unitPrice = item.basePriceMinor + item.variantDeltaMinor + modSum;

              return (
                <div
                  key={item.key}
                  className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-4">
                    <Link
                      href={`/dishes/${item.slug}`}
                      className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-gray-100"
                    >
                      <DishImage
                        src={item.imageSrc}
                        alt={item.name}
                        sizes="80px"
                        className="object-cover"
                      />
                    </Link>

                    <div>
                      <Link
                        href={`/dishes/${item.slug}`}
                        className="text-base font-bold text-gray-900 hover:text-[#d92323]"
                      >
                        {item.name}
                      </Link>
                      {(item.variantName || item.modifiers.length > 0) && (
                        <p className="mt-0.5 text-xs text-gray-500">
                          {[item.variantName, ...item.modifiers.map((m) => m.optionName)]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      {item.specialInstructions && (
                        <p className="mt-1 text-xs italic text-gray-400">
                          Note: &ldquo;{item.specialInstructions}&rdquo;
                        </p>
                      )}
                      <p className="mt-1.5 tabular-nums font-mono text-xs text-gray-500">
                        {formatMoney(unitPrice, restaurant.currency, restaurant.countryCode)} each
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => stepItem(item.key, -1)}
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="rounded-lg p-1.5 text-gray-700 hover:bg-white cursor-pointer"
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
                        className="rounded-lg p-1.5 text-gray-700 hover:bg-white cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                        {formatMoney(
                          unitPrice * item.quantity,
                          restaurant.currency,
                          restaurant.countryCode
                        )}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bill & Coupon Summary */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-base font-extrabold text-gray-900">Order Mode</h2>
              <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-gray-100 p-1">
                {settings.enabledOrderTypes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`rounded-lg py-2 text-xs font-bold capitalize cursor-pointer ${
                      mode === m
                        ? "bg-[#d92323] text-white shadow-xs"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {m.replace("_", "-")}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Apply Coupon
              </h3>

              {appliedCoupon ? (
                <div className="mt-2 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-emerald-800">
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    {appliedCoupon.code} applied
                  </span>
                  <button
                    type="button"
                    onClick={removeCoupon}
                    className="font-semibold text-emerald-900 underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const ok = await applyCoupon(codeInput);
                      if (ok) setCodeInput("");
                    }}
                    className="mt-2 flex gap-2"
                  >
                    <input
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="Enter promo code"
                      className="h-10 flex-1 rounded-xl border border-gray-200 px-3 text-xs uppercase placeholder:normal-case focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                    />
                    <button
                      type="submit"
                      disabled={couponLoading}
                      className="h-10 rounded-xl bg-gray-900 px-4 text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-50 cursor-pointer"
                    >
                      {couponLoading ? "..." : "Apply"}
                    </button>
                  </form>
                  {couponError && (
                    <p className="mt-1.5 text-xs text-rose-600">{couponError}</p>
                  )}
                  {offers.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {offers.slice(0, 3).map((offer) => (
                        <button
                          key={offer.id}
                          type="button"
                          onClick={() => applyCoupon(offer.code)}
                          className="rounded-lg border border-dashed border-red-300 bg-red-50/60 px-2.5 py-1 font-mono text-[11px] font-bold text-[#d92323] hover:bg-red-50 cursor-pointer"
                        >
                          {offer.code}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="space-y-2 border-t border-gray-100 pt-4 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Item Subtotal</span>
                <span className="tabular-nums font-mono font-semibold text-gray-900">
                  {formatMoney(subtotalMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>
              {discountMinor > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon Discount ({appliedCoupon?.code})</span>
                  <span className="tabular-nums font-mono font-bold">
                    -{formatMoney(discountMinor, restaurant.currency, restaurant.countryCode)}
                  </span>
                </div>
              )}
              {mode === "delivery" && (
                <div className="flex justify-between">
                  <span>Delivery Charges</span>
                  <span className="tabular-nums font-mono font-semibold text-gray-900">
                    {deliveryFeeMinor === 0
                      ? "FREE"
                      : formatMoney(
                          deliveryFeeMinor,
                          restaurant.currency,
                          restaurant.countryCode
                        )}
                  </span>
                </div>
              )}
              {serviceChargeMinor > 0 && (
                <div className="flex justify-between">
                  <span>Service Charge</span>
                  <span className="tabular-nums font-mono font-semibold text-gray-900">
                    {formatMoney(serviceChargeMinor, restaurant.currency, restaurant.countryCode)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST ({(settings.taxRateBps / 100).toFixed(0)}%)</span>
                <span className="tabular-nums font-mono font-semibold text-gray-900">
                  {formatMoney(taxMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>

              <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-extrabold text-gray-900">
                <span>Grand Total</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(grandTotalMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>
            </div>

            {mode === "delivery" && subtotalMinor < settings.minDeliveryOrderMinor && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                Minimum order for delivery is{" "}
                {formatMoney(
                  settings.minDeliveryOrderMinor,
                  restaurant.currency,
                  restaurant.countryCode
                )}
                . Add more items or switch to Takeaway.
              </p>
            )}

            <Link
              href="/checkout"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#d92323] text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#b91c1c]"
            >
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
