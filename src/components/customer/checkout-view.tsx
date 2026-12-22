"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { openRazorpayCheckout } from "@/lib/razorpay-checkout";
import { cn } from "@/lib/utils";
import type { CustomerAddressDTO } from "@/modules/account/service";
import type { PublicStorefrontDTO } from "@/modules/catalog/service";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

type CheckoutStep = 1 | 2 | 3;

export function CheckoutView({
  storefront,
  initialUser,
  savedAddresses,
}: {
  storefront: PublicStorefrontDTO;
  initialUser: { id: string; name: string; email: string; phone: string | null } | null;
  savedAddresses: CustomerAddressDTO[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { restaurant, settings, tables } = storefront;
  const {
    items,
    subtotalMinor,
    discountMinor,
    deliveryFeeMinor,
    serviceChargeMinor,
    taxMinor,
    grandTotalMinor,
    mode,
    setMode,
    appliedCoupon,
    clearCart,
    saveRecentOrder,
    tableContext,
  } = useCart();

  const [step, setStep] = React.useState<CheckoutStep>(1);
  const [customerName, setCustomerName] = React.useState(initialUser?.name ?? "");
  const [customerPhone, setCustomerPhone] = React.useState(initialUser?.phone ?? "");
  const [customerEmail, setCustomerEmail] = React.useState(initialUser?.email ?? "");
  const [manualTableId, setSelectedTableId] = React.useState<string | null>(null);
  const contextTableId = React.useMemo(() => {
    if (!tableContext) return null;
    if (tableContext.diningTableId) return tableContext.diningTableId;
    if (tableContext.tableNumber) {
      const match = tables.find(
        (t) => t.tableNumber.toUpperCase() === tableContext.tableNumber.toUpperCase()
      );
      if (match) return match.id;
    }
    return null;
  }, [tableContext, tables]);
  const selectedTableId = manualTableId ?? contextTableId ?? tables[0]?.id ?? "";

  const defaultAddr =
    savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0] ?? null;
  const [line1, setLine1] = React.useState(defaultAddr?.line1 ?? "");
  const [line2, setLine2] = React.useState(defaultAddr?.line2 ?? "");
  const [city, setCity] = React.useState(defaultAddr?.city ?? restaurant.city ?? "Bengaluru");
  const [state, setState] = React.useState(defaultAddr?.state ?? restaurant.state ?? "Karnataka");
  const [postalCode, setPostalCode] = React.useState(defaultAddr?.postalCode ?? "");
  const [landmark, setLandmark] = React.useState(defaultAddr?.deliveryNotes ?? "");
  const [instructions, setInstructions] = React.useState("");

  const razorpayReady = Boolean(settings.onlinePaymentsEnabled && settings.razorpayKeyId);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = React.useState<
    "cash_on_delivery" | "pay_at_counter" | "cash" | "upi" | "card_online"
  >(mode === "delivery" ? "cash_on_delivery" : "pay_at_counter");
  const paymentMethod =
    mode === "delivery"
      ? selectedPaymentMethod === "card_online" && razorpayReady
        ? "card_online"
        : "cash_on_delivery"
      : selectedPaymentMethod === "cash_on_delivery"
        ? "pay_at_counter"
        : selectedPaymentMethod === "card_online" && !razorpayReady
          ? "pay_at_counter"
          : selectedPaymentMethod;

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const idempotencyKeyRef = React.useRef<string>("");

  React.useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `order-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
  }, []);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-[1400px] px-4 py-16 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-md rounded-3xl border border-gray-200 bg-white p-10 text-center">
          <h1 className="text-xl font-extrabold text-gray-900">Your cart is empty</h1>
          <p className="mt-2 text-sm text-gray-500">
            Add dishes from the menu before checking out.
          </p>
          <Link
            href="/menu"
            className="mt-5 inline-flex h-11 items-center rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white"
          >
            Browse Menu
          </Link>
        </div>
      </div>
    );
  }

  const belowDeliveryMin =
    mode === "delivery" && subtotalMinor < settings.minDeliveryOrderMinor;

  const validateStep1 = (): boolean => {
    setErrorMsg(null);
    if (customerName.trim().length < 2) {
      setErrorMsg("Please enter your full name.");
      return false;
    }
    if (customerPhone.trim().length < 7) {
      setErrorMsg("Please enter a valid contact phone number.");
      return false;
    }
    if (mode === "delivery") {
      if (line1.trim().length < 4 || city.trim().length < 2 || postalCode.trim().length < 4) {
        setErrorMsg("Please complete your delivery address (street, city, and postal code).");
        return false;
      }
      if (belowDeliveryMin) {
        setErrorMsg(
          `Minimum order for delivery is ${formatMoney(
            settings.minDeliveryOrderMinor,
            restaurant.currency,
            restaurant.countryCode
          )}.`
        );
        return false;
      }
    }
    return true;
  };

  const handlePlaceOrder = async () => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = crypto.randomUUID();
    }
    try {
      const selectedTable = tables.find((t) => t.id === selectedTableId);
      const payload = {
        idempotencyKey: idempotencyKeyRef.current,
        orderType: mode,
        paymentMethod,
        diningTableId: mode === "dine_in" && selectedTableId ? selectedTableId : null,
        tableNumber:
          mode === "dine_in"
            ? selectedTable?.tableNumber ?? tableContext?.tableNumber ?? null
            : null,
        qrToken: mode === "dine_in" ? tableContext?.qrToken ?? null : null,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        deliveryAddress:
          mode === "delivery"
            ? {
                line1: line1.trim(),
                line2: line2.trim() || undefined,
                city: city.trim(),
                state: state.trim() || undefined,
                postalCode: postalCode.trim(),
                landmark: landmark.trim() || undefined,
              }
            : null,
        specialInstructions: instructions.trim() || undefined,
        couponCode: appliedCoupon?.code ?? undefined,
        items: items.map((item) => ({
          dishId: item.dishId,
          variantId: item.variantId,
          modifierOptionIds: item.modifiers.map((m) => m.optionId),
          quantity: item.quantity,
          specialInstructions: item.specialInstructions || undefined,
        })),
      };

      const res = await fetch("/api/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Unable to place order. Please review your details.");
        toast({ title: "Checkout failed", description: data.error, tone: "error" });
        return;
      }

      saveRecentOrder({
        orderNumber: data.order.orderNumber,
        trackingToken: data.trackingToken ?? null,
        totalMinor: data.order.totalMinor,
        status: data.order.status,
        createdAtIso: data.order.createdAtIso,
      });

      const tokenQuery = data.trackingToken
        ? `?token=${encodeURIComponent(data.trackingToken)}`
        : "";
      const targetUrl = `/orders/${encodeURIComponent(data.order.orderNumber)}${tokenQuery}`;

      if (paymentMethod === "card_online" && razorpayReady) {
        const outcome = await openRazorpayCheckout({
          orderNumber: data.order.orderNumber,
          restaurantName: restaurant.name,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim() || null,
          customerPhone: customerPhone.trim(),
        });

        clearCart();
        if (outcome.status === "paid") {
          toast({
            title: `Payment confirmed for ${data.order.orderNumber}!`,
            description: "Your credit card / online payment is verified.",
            tone: "success",
          });
        } else if (outcome.status === "dismissed") {
          toast({
            title: `Order ${data.order.orderNumber} awaiting payment`,
            description: "Complete your online / card payment on the order tracking page.",
            tone: "info",
          });
        } else {
          toast({
            title: `Order ${data.order.orderNumber} created (payment pending)`,
            description: outcome.message,
            tone: "error",
          });
        }
        router.push(targetUrl);
        return;
      }

      clearCart();
      toast({
        title: `Order ${data.order.orderNumber} placed!`,
        description: "Live kitchen tracking is now active.",
        tone: "success",
      });

      router.push(targetUrl);
    } catch {
      setErrorMsg("Network error while placing order. Please retry safely.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:px-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 hover:text-[#d92323]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Cart
          </Link>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900">
            Checkout
          </h1>
        </div>

        {/* Step Indicator */}
        <ol className="flex items-center gap-2 text-xs font-bold">
          {[
            { num: 1 as CheckoutStep, label: "Details & Address" },
            { num: 2 as CheckoutStep, label: "Payment Method" },
            { num: 3 as CheckoutStep, label: "Review & Place" },
          ].map((s, idx) => (
            <li key={s.num} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (s.num < step || (s.num === 2 && validateStep1())) setStep(s.num);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-3 py-1.5 cursor-pointer",
                  step === s.num
                    ? "bg-[#d92323] text-white"
                    : step > s.num
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-gray-100 text-gray-500"
                )}
              >
                <span>{step > s.num ? "✓" : s.num}</span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
              {idx < 2 && <span className="text-gray-300">/</span>}
            </li>
          ))}
        </ol>
      </div>

      {!settings.acceptingOrders && (
        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-800">
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          The kitchen is currently paused and not accepting new orders.
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Step Panels */}
        <div className="space-y-6 lg:col-span-8">
          {step === 1 && (
            <div className="rounded-2xl border border-gray-200 bg-white p-6 space-y-6">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">
                  1. Fulfillment &amp; Contact Information
                </h2>
                <p className="text-xs text-gray-500">
                  Choose how you want to receive your order and who we should contact.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-gray-100 p-1">
                {settings.enabledOrderTypes.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "rounded-lg py-2.5 text-xs font-bold capitalize cursor-pointer",
                      mode === m
                        ? "bg-[#d92323] text-white shadow-xs"
                        : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    {m.replace("_", "-")}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-gray-700">
                    Full Name *
                  </label>
                  <input
                    required
                    name="customerName"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Ananya Verma"
                    className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-gray-700">
                    Phone Number *
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    name="customerPhone"
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-gray-700">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    name="customerEmail"
                    autoComplete="email"
                    spellCheck={false}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                  />
                </div>
              </div>

              {mode === "delivery" && (
                <div className="space-y-4 border-t border-gray-100 pt-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
                      <MapPin className="h-4 w-4 text-[#d92323]" aria-hidden="true" />
                      Delivery Address
                    </h3>
                    {savedAddresses.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {savedAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              setLine1(addr.line1);
                              setLine2(addr.line2 ?? "");
                              setCity(addr.city);
                              setState(addr.state ?? "");
                              setPostalCode(addr.postalCode);
                              setLandmark(addr.deliveryNotes ?? "");
                            }}
                            className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                          >
                            Use {addr.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        Flat / Building / Street *
                      </label>
                      <input
                        required
                        name="streetAddress"
                        autoComplete="street-address"
                        value={line1}
                        onChange={(e) => setLine1(e.target.value)}
                        placeholder="e.g. 402 Maple Residency, 100 Feet Road"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        Area / Apartment (Optional)
                      </label>
                      <input
                        name="addressLine2"
                        autoComplete="address-line2"
                        value={line2}
                        onChange={(e) => setLine2(e.target.value)}
                        placeholder="Indiranagar HAL 2nd Stage"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        City *
                      </label>
                      <input
                        required
                        name="city"
                        autoComplete="address-level2"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        State
                      </label>
                      <input
                        name="state"
                        autoComplete="address-level1"
                        value={state}
                        onChange={(e) => setState(e.target.value)}
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        Postal Code *
                      </label>
                      <input
                        required
                        name="postalCode"
                        autoComplete="postal-code"
                        inputMode="numeric"
                        spellCheck={false}
                        value={postalCode}
                        onChange={(e) => setPostalCode(e.target.value)}
                        placeholder="560038"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus-visible:outline-2 focus-visible:outline-[#d92323]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-xs font-bold text-gray-700">
                        Delivery Instructions / Landmark
                      </label>
                      <input
                        value={landmark}
                        onChange={(e) => setLandmark(e.target.value)}
                        placeholder="e.g. Ring bell twice, leave with security if unavailable"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                      />
                    </div>
                  </div>
                </div>
              )}

              {mode === "dine_in" && (
                <div className="border-t border-gray-100 pt-5">
                  <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-gray-500">
                    Select Dining Table
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {tables.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSelectedTableId(t.id)}
                        className={cn(
                          "rounded-xl border p-3 text-left text-xs cursor-pointer",
                          selectedTableId === t.id
                            ? "border-[#d92323] bg-red-50 text-[#d92323]"
                            : "border-gray-200 text-gray-700 hover:bg-gray-50"
                        )}
                      >
                        <p className="font-mono font-bold">{t.tableNumber}</p>
                        <p className="text-[11px] text-gray-500">
                          {t.zone} · {t.capacity} seats
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold text-gray-700">
                  Kitchen / Order Notes (Optional)
                </label>
                <input
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Cutlery preferences, allergy notes, etc."
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (validateStep1()) setStep(2);
                  }}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                >
                  Continue to Payment
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">
                  2. Select Payment Method
                </h2>
                <p className="text-xs text-gray-500">
                  Only verified payment methods configured for {restaurant.name} are available.
                </p>
              </div>

              <div className="space-y-3">
                {mode === "delivery" ? (
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethod("cash_on_delivery")}
                    className={cn(
                      "flex w-full items-center justify-between rounded-2xl border p-4 text-left cursor-pointer",
                      paymentMethod === "cash_on_delivery"
                        ? "border-[#d92323] bg-red-50/50 ring-1 ring-[#d92323]"
                        : "border-gray-200 hover:bg-gray-50"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                        <Banknote className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">
                          Cash / UPI on Delivery
                        </p>
                        <p className="text-xs text-gray-500">
                          Pay directly when your order arrives at your doorstep.
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Available
                    </span>
                  </button>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      {
                        id: "pay_at_counter" as const,
                        title: "Pay at Counter",
                        desc: "Settle at counter after meal",
                      },
                      {
                        id: "cash" as const,
                        title: "Cash",
                        desc: "Pay in cash directly",
                      },
                      {
                        id: "upi" as const,
                        title: "UPI at Table / Counter",
                        desc: "Scan UPI QR with staff",
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedPaymentMethod(opt.id)}
                        className={cn(
                          "flex flex-col justify-between rounded-2xl border p-4 text-left cursor-pointer",
                          paymentMethod === opt.id
                            ? "border-[#d92323] bg-red-50/50 ring-1 ring-[#d92323]"
                            : "border-gray-200 hover:bg-gray-50"
                        )}
                      >
                        <p className="text-sm font-bold text-gray-900">{opt.title}</p>
                        <p className="mt-1 text-xs text-gray-500">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                )}

                {razorpayReady ? (
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethod("card_online")}
                    className={cn(
                      "flex w-full items-center justify-between rounded-2xl border p-4 text-left cursor-pointer",
                      paymentMethod === "card_online"
                        ? "border-[#d92323] bg-red-50/50 ring-1 ring-[#d92323]"
                        : "border-gray-200 hover:bg-gray-50"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                        <CreditCard className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-900">
                          Credit / Debit Card &amp; Online Payment
                        </p>
                        <p className="text-xs text-gray-500">
                          Visa, Mastercard, RuPay, Amex, UPI &amp; NetBanking via Razorpay.
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      Available
                    </span>
                  </button>
                ) : (
                  <div
                    aria-disabled="true"
                    className="flex items-center justify-between rounded-2xl border border-dashed border-gray-200 bg-gray-50 p-4 opacity-75"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-200 text-gray-500">
                        <CreditCard className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-gray-700">
                          Credit / Debit Card &amp; Online Payment
                        </p>
                        <p className="text-xs text-gray-500">
                          Not configured yet — enable Razorpay Key ID &amp; Secret in Admin → Settings to accept real online &amp; card payments.
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-gray-200 px-2.5 py-0.5 text-[11px] font-bold text-gray-600">
                      Not Configured
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#d92323] px-6 text-sm font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                >
                  Review Order
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900">
                  3. Review &amp; Confirm Order
                </h2>
                <p className="text-xs text-gray-500">
                  Server-verified pricing, live stock check, and instant kitchen dispatch.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 rounded-2xl bg-gray-50 p-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-bold uppercase tracking-wider text-gray-400">Customer</p>
                  <p className="mt-1 font-bold text-gray-900">{customerName}</p>
                  <p className="text-gray-600">{customerPhone}</p>
                  {customerEmail && <p className="text-gray-500">{customerEmail}</p>}
                </div>
                <div>
                  <p className="font-bold uppercase tracking-wider text-gray-400">
                    Fulfillment &amp; Payment
                  </p>
                  <p className="mt-1 font-bold capitalize text-gray-900">
                    {mode.replace("_", "-")} ·{" "}
                    {paymentMethod.replaceAll("_", " ")}
                  </p>
                  {mode === "delivery" && (
                    <p className="mt-0.5 text-gray-600">
                      {line1}, {city} {postalCode}
                    </p>
                  )}
                </div>
              </div>

              <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200">
                {items.map((item) => {
                  const modSum = item.modifiers.reduce((s, m) => s + m.priceDeltaMinor, 0);
                  const unitPrice = item.basePriceMinor + item.variantDeltaMinor + modSum;
                  return (
                    <li key={item.key} className="flex items-center justify-between px-4 py-3 text-xs">
                      <div>
                        <p className="font-bold text-gray-900">
                          {item.quantity}× {item.name}
                        </p>
                        {(item.variantName || item.modifiers.length > 0) && (
                          <p className="text-gray-500">
                            {[item.variantName, ...item.modifiers.map((m) => m.optionName)]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                      <span className="tabular-nums font-mono font-bold text-gray-900">
                        {formatMoney(
                          unitPrice * item.quantity,
                          restaurant.currency,
                          restaurant.countryCode
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-4 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting || !settings.acceptingOrders}
                  onClick={handlePlaceOrder}
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#d92323] px-7 text-sm font-extrabold text-white shadow-md hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {submitting
                    ? "Placing Order..."
                    : `Place Order · ${formatMoney(
                        grandTotalMinor,
                        restaurant.currency,
                        restaurant.countryCode
                      )}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Order Summary Sidebar */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-extrabold text-gray-900">Order Summary</h2>
            <ul className="space-y-2 text-xs text-gray-600">
              {items.map((item) => {
                const modSum = item.modifiers.reduce((s, m) => s + m.priceDeltaMinor, 0);
                const line = (item.basePriceMinor + item.variantDeltaMinor + modSum) * item.quantity;
                return (
                  <li key={item.key} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.quantity}× {item.name}
                    </span>
                    <span className="tabular-nums font-mono font-semibold text-gray-900">
                      {formatMoney(line, restaurant.currency, restaurant.countryCode)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-1.5 border-t border-gray-100 pt-3 text-xs text-gray-600">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(subtotalMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>
              {discountMinor > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({appliedCoupon?.code})</span>
                  <span className="tabular-nums font-mono font-bold">
                    -{formatMoney(discountMinor, restaurant.currency, restaurant.countryCode)}
                  </span>
                </div>
              )}
              {mode === "delivery" && (
                <div className="flex justify-between">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums font-mono">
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
                  <span className="tabular-nums font-mono">
                    {formatMoney(serviceChargeMinor, restaurant.currency, restaurant.countryCode)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST ({(settings.taxRateBps / 100).toFixed(0)}%)</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(taxMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>
              <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-extrabold text-gray-900">
                <span>Payable Total</span>
                <span className="tabular-nums font-mono">
                  {formatMoney(grandTotalMinor, restaurant.currency, restaurant.countryCode)}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-gray-50 p-3 text-[11px] text-gray-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>
                Protected by server-side price verification, atomic stock reservation, and
                duplicate-order protection.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
