"use client";

import * as React from "react";
import Link from "next/link";
import {
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Info,
  MapPin,
  ShieldCheck,
  Smartphone,
  Store,
} from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";
import { cn } from "@/lib/utils";
import type { PublicStorefrontDTO } from "@/modules/catalog/service";

const LUNCH_SLOTS = ["12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00"];
const DINNER_SLOTS = [
  "18:30",
  "18:45",
  "19:00",
  "19:30",
  "20:00",
  "20:15",
  "20:30",
  "20:45",
  "21:00",
  "21:30",
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

type PaymentMethod = "upi" | "card" | "pay_at_venue";

function getDepositRule(guestCount: number) {
  if (guestCount <= 2) {
    return {
      label: "Small Table (1–2 guests)",
      amountInr: 200,
      ruleText: "₹200 flat table deposit",
      cancellationWindow: "4 hours",
    };
  }
  if (guestCount <= 4) {
    return {
      label: "Family Table (3–4 guests)",
      amountInr: 400,
      ruleText: "₹400 flat table deposit",
      cancellationWindow: "4 hours",
    };
  }
  if (guestCount <= 8) {
    return {
      label: "Group Table (5–8 guests)",
      amountInr: guestCount * 100,
      ruleText: "₹100 per guest refundable deposit",
      cancellationWindow: "6 hours",
    };
  }
  return {
    label: "Large Party (9+ guests)",
    amountInr: guestCount * 150,
    ruleText: "₹150 per guest refundable deposit",
    cancellationWindow: "24 hours",
  };
}

function toDateKey(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function formatShortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  return dt.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

interface ConfirmedReservation {
  bookingRef: string;
  guestCount: number;
  reservationDate: string;
  reservationTime: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  depositAmountMinor: number;
  depositTier: string;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  cancellationWindow: string;
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Credit / Debit Card",
  pay_at_venue: "Pay at Restaurant",
};

export function ReserveTableView({ storefront }: { storefront: PublicStorefrontDTO }) {
  const { restaurant } = storefront;
  const today = React.useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const [step, setStep] = React.useState<1 | 2 | 3 | 4 | 5>(1);
  const [showMoreGuests, setShowMoreGuests] = React.useState(false);
  const [guests, setGuests] = React.useState<number | null>(null);

  const [viewYear, setViewYear] = React.useState(today.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(today.getMonth());
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null);
  const [selectedTime, setSelectedTime] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);

  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>("upi");
  const [upiId, setUpiId] = React.useState("");
  const [cardLast4, setCardLast4] = React.useState("");

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState<ConfirmedReservation | null>(null);

  const guestOptions = showMoreGuests
    ? Array.from({ length: 20 }, (_, i) => i + 1)
    : Array.from({ length: 12 }, (_, i) => i + 1);

  const depositRule = getDepositRule(guests ?? 2);

  const calendarCells = React.useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; key: string; disabled: boolean; isToday: boolean } | null> = [];
    for (let i = 0; i < startOffset; i += 1) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const cellDate = new Date(viewYear, viewMonth, day);
      cells.push({
        day,
        key: toDateKey(viewYear, viewMonth, day),
        disabled: cellDate.getTime() < today.getTime(),
        isToday: cellDate.getTime() === today.getTime(),
      });
    }
    return cells;
  }, [viewYear, viewMonth, today]);

  const address = [
    restaurant.addressLine1,
    restaurant.city,
    restaurant.state,
    restaurant.postalCode,
  ]
    .filter(Boolean)
    .join(", ");

  const canGoPrevMonth =
    viewYear > today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth > today.getMonth());

  const handleContinueToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError("Please accept the reservation terms and hold policy to continue.");
      return;
    }
    setError(null);
    setStep(5);
  };

  const handleConfirmBooking = async () => {
    if (!guests || !selectedDate || !selectedTime) return;
    if (paymentMethod === "upi" && upiId.trim() && !upiId.includes("@")) {
      setError("Enter a valid UPI ID (e.g. name@okaxis) or leave it blank to pay via app.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestCount: guests,
          reservationDate: selectedDate,
          reservationTime: selectedTime,
          guestName: name.trim(),
          guestEmail: email.trim(),
          guestPhone: `+91 ${phone.trim()}`,
          notes: notes.trim() || undefined,
          paymentMethod,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not complete your reservation.");
        return;
      }
      setConfirmed(data.reservation);
    } catch {
      setError("Network error while confirming reservation.");
    } finally {
      setSubmitting(false);
    }
  };

  const stepItems = [
    { num: 1 as const, label: guests ? `${guests}p` : "People" },
    { num: 2 as const, label: selectedDate ? formatShortDate(selectedDate).split(",")[1]?.trim() || "Date" : "Date" },
    { num: 3 as const, label: selectedTime ?? "Time" },
    { num: 4 as const, label: "Details" },
    { num: 5 as const, label: "Payment" },
  ];

  return (
    <div className="mx-auto grid min-h-[calc(100vh-140px)] max-w-[1400px] grid-cols-1 lg:grid-cols-12">
      {/* Left: 5-Step Booking Wizard */}
      <div className="flex flex-col items-center justify-start px-4 py-10 sm:px-8 lg:col-span-7 lg:py-14">
        <div className="w-full max-w-lg text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-[#d92323]">
            Table Reservation
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-gray-900">
            Book a table at <span className="text-[#d92323]">{restaurant.name}</span>
          </h1>
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-gray-500">
            <MapPin className="h-3.5 w-3.5 text-[#d92323]" aria-hidden="true" />
            <span>{address || "12 MG Road, Indiranagar, Bengaluru"}</span>
          </p>
        </div>

        <div className="mt-8 w-full max-w-lg rounded-3xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
          {confirmed ? (
            <div className="animate-fade-in space-y-5 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CalendarCheck className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Booking Confirmed
                </p>
                <h2 className="mt-1 text-2xl font-extrabold text-gray-900">
                  We can&apos;t wait to host you!
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Reference:{" "}
                  <span className="font-mono font-bold text-gray-900">
                    {confirmed.bookingRef}
                  </span>
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-xs">
                <div>
                  <p className="text-[11px] text-gray-500">Guests</p>
                  <p className="mt-0.5 font-extrabold text-gray-900">{confirmed.guestCount}</p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-500">Date</p>
                  <p className="mt-0.5 font-extrabold text-gray-900">
                    {formatShortDate(confirmed.reservationDate)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-gray-500">Time</p>
                  <p className="mt-0.5 font-mono font-extrabold text-gray-900">
                    {confirmed.reservationTime}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-left text-xs text-emerald-900">
                <div>
                  <p className="font-bold">
                    {confirmed.paymentStatus === "paid_advance"
                      ? `Deposit Paid: ₹${(confirmed.depositAmountMinor / 100).toFixed(0)}`
                      : `Deposit Due at Table: ₹${(confirmed.depositAmountMinor / 100).toFixed(0)}`}
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    {PAYMENT_LABELS[confirmed.paymentMethod]} · 100% adjusted in your final bill
                  </p>
                </div>
                <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-1">
                <Link
                  href="/menu?mode=dine_in"
                  className="pressable inline-flex h-10 items-center rounded-xl bg-[#d92323] px-5 text-xs font-bold text-white hover:bg-[#b91c1c]"
                >
                  Preview Dine-in Menu
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmed(null);
                    setStep(1);
                    setGuests(null);
                    setSelectedDate(null);
                    setSelectedTime(null);
                    setNotes("");
                    setAcceptedTerms(false);
                    setPaymentMethod("upi");
                  }}
                  className="pressable inline-flex h-10 items-center rounded-xl border border-gray-200 bg-white px-5 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Book Another Table
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Stepper */}
              <div className="mb-8 flex items-center justify-between">
                {stepItems.map((item, idx) => {
                  const done = step > item.num;
                  const active = step === item.num;
                  const clickable = item.num < step;
                  return (
                    <React.Fragment key={item.num}>
                      <button
                        type="button"
                        disabled={!clickable}
                        onClick={() => clickable && setStep(item.num)}
                        className={cn(
                          "flex flex-col items-center gap-1.5 text-center",
                          clickable ? "cursor-pointer" : "cursor-default"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold transition-colors",
                            done || active
                              ? "bg-[#d92323] text-white"
                              : "border border-gray-300 bg-white text-gray-500"
                          )}
                        >
                          {done ? <Check className="h-4 w-4" aria-hidden="true" /> : item.num}
                        </span>
                        <span
                          className={cn(
                            "max-w-[58px] truncate text-[10px] font-semibold",
                            active || done ? "text-gray-900" : "text-gray-400"
                          )}
                        >
                          {item.label}
                        </span>
                      </button>
                      {idx < stepItems.length - 1 && (
                        <div
                          className={cn(
                            "mx-1 mb-5 h-px flex-1",
                            step > item.num ? "bg-[#d92323]" : "bg-gray-200"
                          )}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Step 1: Guests */}
              {step === 1 && (
                <div className="animate-fade-in space-y-5 text-center">
                  <h2 className="text-xl font-extrabold text-gray-900">How many people?</h2>
                  <div className="grid grid-cols-4 gap-3">
                    {guestOptions.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          setGuests(n);
                          setStep(2);
                        }}
                        className={cn(
                          "pressable mx-auto flex h-14 w-14 items-center justify-center rounded-full text-sm font-bold cursor-pointer",
                          guests === n
                            ? "bg-[#d92323] text-white shadow-md shadow-red-900/20"
                            : "bg-gray-100 text-gray-900 hover:bg-rose-50 hover:text-[#d92323]"
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMoreGuests((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#d92323] hover:underline cursor-pointer"
                  >
                    <ChevronDown
                      className={cn("h-3.5 w-3.5 transition-transform", showMoreGuests && "rotate-180")}
                      aria-hidden="true"
                    />
                    {showMoreGuests ? "Show fewer" : "More"}
                  </button>
                </div>
              )}

              {/* Step 2: Date */}
              {step === 2 && (
                <div className="animate-fade-in space-y-5">
                  <h2 className="text-center text-xl font-extrabold text-gray-900">Which day?</h2>
                  <div className="flex items-center justify-between px-2">
                    <button
                      type="button"
                      disabled={!canGoPrevMonth}
                      onClick={() => {
                        if (viewMonth === 0) {
                          setViewMonth(11);
                          setViewYear((y) => y - 1);
                        } else {
                          setViewMonth((m) => m - 1);
                        }
                      }}
                      aria-label="Previous month"
                      className="pressable rounded-lg p-1.5 text-gray-600 hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <p className="text-sm font-bold text-gray-900">
                      {MONTHS[viewMonth]} {viewYear}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (viewMonth === 11) {
                          setViewMonth(0);
                          setViewYear((y) => y + 1);
                        } else {
                          setViewMonth((m) => m + 1);
                        }
                      }}
                      aria-label="Next month"
                      className="pressable rounded-lg p-1.5 text-gray-600 hover:bg-gray-100 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-y-2 text-center text-xs">
                    {WEEKDAYS.map((wd) => (
                      <div key={wd} className="pb-1 text-[11px] font-bold text-gray-500">
                        {wd}
                      </div>
                    ))}
                    {calendarCells.map((cell, idx) =>
                      cell === null ? (
                        <div key={`empty-${idx}`} />
                      ) : (
                        <button
                          key={cell.key}
                          type="button"
                          disabled={cell.disabled}
                          onClick={() => {
                            setSelectedDate(cell.key);
                            setStep(3);
                          }}
                          className={cn(
                            "pressable mx-auto flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                            cell.disabled
                              ? "cursor-not-allowed text-gray-300"
                              : selectedDate === cell.key
                                ? "bg-[#d92323] text-white shadow-sm cursor-pointer"
                                : cell.isToday
                                  ? "bg-gray-100 text-gray-900 ring-1 ring-[#d92323]/40 hover:bg-rose-50 cursor-pointer"
                                  : "text-gray-800 hover:bg-rose-50 hover:text-[#d92323] cursor-pointer"
                          )}
                        >
                          {cell.day}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Step 3: Time */}
              {step === 3 && (
                <div className="animate-fade-in space-y-5">
                  <h2 className="text-center text-xl font-extrabold text-gray-900">Which time?</h2>
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <p>
                      Refundable table deposit for <span className="font-bold">{depositRule.label}</span>:{" "}
                      <span className="font-bold">₹{depositRule.amountInr}</span> (100% adjusted in your final bill).
                      Free cancellation up to <span className="font-bold">{depositRule.cancellationWindow}</span> before arrival.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Lunch Service
                    </p>
                    <div className="grid grid-cols-4 gap-2.5">
                      {LUNCH_SLOTS.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => {
                            setSelectedTime(slot);
                            setStep(4);
                          }}
                          className={cn(
                            "pressable flex h-12 items-center justify-center rounded-full font-mono text-xs font-bold cursor-pointer",
                            selectedTime === slot
                              ? "bg-[#d92323] text-white shadow-sm"
                              : "bg-gray-100 text-gray-900 hover:bg-rose-50 hover:text-[#d92323]"
                          )}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Dinner Service
                    </p>
                    <div className="grid grid-cols-4 gap-2.5">
                      {DINNER_SLOTS.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => {
                            setSelectedTime(slot);
                            setStep(4);
                          }}
                          className={cn(
                            "pressable flex h-12 items-center justify-center rounded-full font-mono text-xs font-bold cursor-pointer",
                            selectedTime === slot
                              ? "bg-[#d92323] text-white shadow-sm"
                              : "bg-gray-100 text-gray-900 hover:bg-rose-50 hover:text-[#d92323]"
                          )}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4: Contact Details */}
              {step === 4 && (
                <form onSubmit={handleContinueToPayment} className="animate-fade-in space-y-4">
                  <h2 className="text-center text-xl font-extrabold text-gray-900">
                    Your contact information
                  </h2>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-700">Name *</label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      className="h-11 w-full rounded-xl border border-gray-200 px-3.5 text-sm focus:border-[#d92323] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-700">Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 w-full rounded-xl border border-gray-200 px-3.5 text-sm focus:border-[#d92323] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-700">
                      Phone number *
                    </label>
                    <div className="flex overflow-hidden rounded-xl border border-gray-200 focus-within:border-[#d92323]">
                      <span className="flex items-center bg-gray-50 px-3 text-xs font-bold text-gray-600 border-r border-gray-200">
                        IN +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="98765 43210"
                        className="h-11 flex-1 px-3 text-sm focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-gray-700">
                      Message (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Birthday, high chair, window seat..."
                      className="w-full rounded-xl border border-gray-200 p-3 text-sm focus:border-[#d92323] focus:outline-none"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="h-4 w-4 rounded border-gray-300 accent-[#d92323]"
                    />
                    <span>I accept the reservation terms and hold policy.</span>
                  </label>

                  {error && (
                    <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="pressable h-12 w-full rounded-full bg-[#d92323] text-sm font-bold text-white shadow-md hover:bg-[#b91c1c] cursor-pointer"
                  >
                    Continue to Payment (₹{depositRule.amountInr})
                  </button>
                </form>
              )}

              {/* Step 5: Payment & Deposit */}
              {step === 5 && (
                <div className="animate-fade-in space-y-5">
                  <h2 className="text-center text-xl font-extrabold text-gray-900">
                    Table Deposit &amp; Payment
                  </h2>

                  <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-950">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{depositRule.label}</span>
                      <span className="font-mono text-base font-extrabold text-sky-950">
                        ₹{depositRule.amountInr}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-sky-800">
                      {depositRule.ruleText} ·{" "}
                      <span className="font-bold">100% adjusted in your final bill</span>. Free
                      cancellation up to {depositRule.cancellationWindow} before{" "}
                      {selectedDate ? formatShortDate(selectedDate) : ""} at {selectedTime}.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      Choose Payment Method
                    </p>

                    <button
                      type="button"
                      onClick={() => setPaymentMethod("upi")}
                      className={cn(
                        "pressable flex w-full items-center justify-between rounded-xl border p-3.5 text-left cursor-pointer",
                        paymentMethod === "upi"
                          ? "border-[#d92323] bg-rose-50/50 ring-1 ring-[#d92323]/25"
                          : "border-gray-200 bg-white hover:bg-gray-50"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                          <Smartphone className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-gray-900">UPI (Instant)</p>
                          <p className="text-[11px] text-gray-500">GPay, PhonePe, Paytm, BHIM</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-700">Recommended</span>
                    </button>

                    {paymentMethod === "upi" && (
                      <input
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="Optional UPI ID (e.g. yourname@okaxis)"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 text-xs focus:border-[#d92323] focus:outline-none"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => setPaymentMethod("card")}
                      className={cn(
                        "pressable flex w-full items-center justify-between rounded-xl border p-3.5 text-left cursor-pointer",
                        paymentMethod === "card"
                          ? "border-[#d92323] bg-rose-50/50 ring-1 ring-[#d92323]/25"
                          : "border-gray-200 bg-white hover:bg-gray-50"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                          <CreditCard className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-gray-900">Credit / Debit Card</p>
                          <p className="text-[11px] text-gray-500">Visa, Mastercard, RuPay</p>
                        </div>
                      </div>
                    </button>

                    {paymentMethod === "card" && (
                      <input
                        value={cardLast4}
                        maxLength={4}
                        onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="Card ending 4 digits (demo reference)"
                        className="h-10 w-full rounded-xl border border-gray-200 px-3 font-mono text-xs focus:border-[#d92323] focus:outline-none"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() => setPaymentMethod("pay_at_venue")}
                      className={cn(
                        "pressable flex w-full items-center justify-between rounded-xl border p-3.5 text-left cursor-pointer",
                        paymentMethod === "pay_at_venue"
                          ? "border-[#d92323] bg-rose-50/50 ring-1 ring-[#d92323]/25"
                          : "border-gray-200 bg-white hover:bg-gray-50"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                          <Store className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-gray-900">Pay at Restaurant</p>
                          <p className="text-[11px] text-gray-500">
                            Hold table by phone · pay ₹{depositRule.amountInr} deposit on arrival
                          </p>
                        </div>
                      </div>
                    </button>
                  </div>

                  {error && (
                    <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      {error}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleConfirmBooking}
                    className="pressable h-12 w-full rounded-full bg-[#d92323] text-sm font-bold text-white shadow-md hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
                  >
                    {submitting
                      ? "Confirming..."
                      : paymentMethod === "pay_at_venue"
                        ? "Confirm Reservation (Pay at Venue)"
                        : `Pay ₹${depositRule.amountInr} & Confirm`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right: Full-Height Dining Photography */}
      <div className="relative hidden min-h-[560px] overflow-hidden bg-[#141416] lg:col-span-5 lg:block">
        <DishImage
          src="/images/hero-feast.jpg"
          alt={`Dining at ${restaurant.name}`}
          priority
          sizes="42vw"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        <div className="absolute bottom-8 left-8 right-8 rounded-2xl border border-white/15 bg-black/55 p-5 text-white backdrop-blur-md">
          <p className="text-xs font-bold uppercase tracking-wider text-[#ffbc0d]">
            Warm Hospitality
          </p>
          <p className="mt-1 text-lg font-extrabold">{restaurant.name}</p>
          <p className="mt-1 text-xs text-gray-300">
            ₹200 (1–2) · ₹400 (3–4) · ₹100/guest (5–8) · ₹150/guest (9+) refundable deposit — 100% adjusted in your final bill.
          </p>
        </div>
      </div>
    </div>
  );
}
