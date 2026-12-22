"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, PackageSearch } from "lucide-react";
import type { OrderDetailDTO } from "@/modules/orders/service";
import { formatDateTime } from "@/lib/date-format";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

export function OrdersHubView({
  accountOrders,
  currency,
  countryCode,
  isAuthenticated,
}: {
  accountOrders: OrderDetailDTO[];
  currency: string;
  countryCode: string;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const { recentOrders } = useCart();

  const [orderNumber, setOrderNumber] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [searching, setSearching] = React.useState(false);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanNum = orderNumber.trim().toUpperCase();
    const cleanPhone = phone.trim();
    if (!cleanNum || !cleanPhone) {
      setError("Enter both your Order Number and Phone Number.");
      return;
    }

    setSearching(true);
    try {
      const res = await fetch(
        `/api/v1/orders?orderNumber=${encodeURIComponent(cleanNum)}&phone=${encodeURIComponent(
          cleanPhone
        )}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Order not found or phone number did not match.");
        return;
      }
      router.push(
        `/orders/${encodeURIComponent(cleanNum)}?phone=${encodeURIComponent(cleanPhone)}`
      );
    } catch {
      setError("Unable to search orders right now.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 sm:px-6 lg:px-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
          Live Kitchen &amp; Delivery Updates
        </p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900">
          Track Your Order
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="rounded-3xl border border-gray-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-[#d92323]">
              <PackageSearch className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-gray-900">Find an Order</h2>
              <p className="text-xs text-gray-500">
                Look up any guest or customer order using its number &amp; phone.
              </p>
            </div>
          </div>

          <form onSubmit={handleLookup} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-gray-700">
                Order Number
              </label>
              <input
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="e.g. SG-1001"
                className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-sm uppercase placeholder:normal-case focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-gray-700">
                Phone Number Used at Checkout
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
              />
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={searching}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d92323] text-sm font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
            >
              {searching ? "Checking..." : "Track Order"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </div>

        <div className="space-y-6 lg:col-span-7">
          {isAuthenticated && (
            <div className="rounded-3xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-base font-extrabold text-gray-900">
                Your Account Orders ({accountOrders.length})
              </h2>
              {accountOrders.length === 0 ? (
                <p className="text-xs text-gray-500">No orders placed under your account yet.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {accountOrders.map((ord) => (
                    <li
                      key={ord.id}
                      className="flex items-center justify-between gap-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-gray-900">
                          {ord.orderNumber} ·{" "}
                          <span className="capitalize">{ord.status.replaceAll("_", " ")}</span>
                        </p>
                        <p className="text-gray-500">
                          {formatDateTime(ord.createdAtIso)} · {ord.items.length} items
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums font-mono font-bold text-gray-900">
                          {formatMoney(ord.totalMinor, currency, countryCode)}
                        </span>
                        <Link
                          href={`/orders/${encodeURIComponent(ord.orderNumber)}`}
                          className="rounded-lg bg-gray-900 px-3 py-1.5 font-bold text-white hover:bg-gray-800"
                        >
                          Track
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {recentOrders.length > 0 && (
            <div className="rounded-3xl border border-gray-200 bg-white p-6">
              <h2 className="mb-4 text-base font-extrabold text-gray-900">
                Recent Orders on This Browser
              </h2>
              <ul className="divide-y divide-gray-100">
                {recentOrders.map((ref) => {
                  const qs = ref.trackingToken
                    ? `?token=${encodeURIComponent(ref.trackingToken)}`
                    : "";
                  return (
                    <li
                      key={ref.orderNumber}
                      className="flex items-center justify-between gap-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-gray-900">{ref.orderNumber}</p>
                        <p className="text-gray-500">
                          {formatDateTime(ref.createdAtIso)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums font-mono font-bold text-gray-900">
                          {formatMoney(ref.totalMinor, currency, countryCode)}
                        </span>
                        <Link
                          href={`/orders/${encodeURIComponent(ref.orderNumber)}${qs}`}
                          className="rounded-lg border border-[#d92323] px-3 py-1.5 font-bold text-[#d92323] hover:bg-red-50"
                        >
                          View Status
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
