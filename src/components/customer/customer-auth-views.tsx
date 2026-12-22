"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, MapPin, Plus, Trash2, User } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/date-format";
import type { CustomerAccountDTO } from "@/modules/account/service";
import type { OrderDetailDTO } from "@/modules/orders/service";
import { formatMoney } from "@/modules/tenancy/currency";

export function CustomerLoginForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const { toast } = useToast();

  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [socialLoading, setSocialLoading] = React.useState<"google" | "facebook" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const handleSocialSignIn = async (provider: "google" | "facebook") => {
    setError(null);
    setSocialLoading(provider);
    try {
      const res = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          callbackURL: "/account",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const providerLabel = provider === "google" ? "Google (Gmail)" : "Facebook";
        const envHint =
          provider === "google"
            ? "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"
            : "FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET";
        const rawMsg = String(data.message || data.error || "");
        if (res.status === 400 || res.status === 404 || /provider/i.test(rawMsg)) {
          setError(
            `${providerLabel} sign-in is not configured yet. Add ${envHint} to .env and restart the server.`
          );
        } else {
          setError(rawMsg || `Could not start ${providerLabel} sign-in.`);
        }
        setSocialLoading(null);
        return;
      }

      if (data?.url && typeof data.url === "string") {
        window.location.href = data.url;
        return;
      }

      router.push("/account");
      router.refresh();
    } catch {
      setError("Network error while starting social sign-in.");
      setSocialLoading(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint =
        mode === "register" ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email";
      const body =
        mode === "register"
          ? { name: name.trim(), email: email.trim(), password, phone: phone.trim() || undefined }
          : { email: email.trim(), password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || data.error || "Authentication failed. Check your credentials.");
        return;
      }

      toast({
        title: mode === "register" ? "Account created!" : "Welcome back!",
        tone: "success",
      });
      router.push("/account");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold text-gray-900">
          {mode === "register" ? "Create Customer Account" : "Customer Sign In"}
        </h1>
        <p className="mt-1 text-xs text-gray-500">
          {mode === "register"
            ? "Save delivery addresses and track all your orders in one place."
            : "Sign in to manage saved addresses and view order history."}
        </p>

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={loading || socialLoading !== null}
            onClick={() => handleSocialSignIn("google")}
            className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-800 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {socialLoading === "google" ? "Connecting..." : "Continue with Google"}
          </button>

          <button
            type="button"
            disabled={loading || socialLoading !== null}
            onClick={() => handleSocialSignIn("facebook")}
            className="pressable inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#1877F2] bg-[#1877F2] px-3 text-xs font-bold text-white hover:bg-[#166FE5] disabled:opacity-50 cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073Z" />
            </svg>
            {socialLoading === "facebook" ? "Connecting..." : "Continue with Facebook"}
          </button>
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-gray-200" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            or with email
          </span>
          <div className="h-px flex-1 bg-gray-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "register" && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-gray-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Nair"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-gray-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold text-gray-700">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-gray-700">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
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
            disabled={loading || socialLoading !== null}
            className="pressable h-11 w-full rounded-xl bg-[#d92323] text-sm font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
          >
            {loading
              ? "Please wait..."
              : mode === "register"
                ? "Create Account"
                : "Sign In"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-gray-500">
          {mode === "register" ? (
            <>
              Already have an account?{" "}
              <Link href="/login" className="font-bold text-[#d92323] hover:underline">
                Sign In
              </Link>
            </>
          ) : (
            <>
              New customer?{" "}
              <Link href="/register" className="font-bold text-[#d92323] hover:underline">
                Create an account
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

export interface CustomerPaymentHistoryItemDTO {
  orderId: string;
  orderNumber: string;
  orderType: string;
  amountMinor: number;
  paymentStatus: string;
  paymentMethod: string;
  createdAtIso: string;
}

export function CustomerAccountView({
  initialAccount,
  orders,
  paymentHistory = [],
  currency,
  countryCode,
}: {
  initialAccount: CustomerAccountDTO;
  orders: OrderDetailDTO[];
  paymentHistory?: CustomerPaymentHistoryItemDTO[];
  currency: string;
  countryCode: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [account, setAccount] = React.useState(initialAccount);
  const [name, setName] = React.useState(initialAccount.user.name);
  const [phone, setPhone] = React.useState(initialAccount.user.phone ?? "");
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [addrLabel, setAddrLabel] = React.useState("Home");
  const [addrLine1, setAddrLine1] = React.useState("");
  const [addrCity, setAddrCity] = React.useState("Bengaluru");
  const [addrPin, setAddrPin] = React.useState("");
  const [addingAddr, setAddingAddr] = React.useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/v1/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Update failed", description: data.error, tone: "error" });
        return;
      }
      setAccount((prev) => ({ ...prev, user: data.user }));
      toast({ title: "Profile updated", tone: "success" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingAddr(true);
    try {
      const res = await fetch("/api/v1/account/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: addrLabel,
          line1: addrLine1,
          city: addrCity,
          postalCode: addrPin,
          isDefault: account.addresses.length === 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Failed to save address", description: data.error, tone: "error" });
        return;
      }
      setAccount((prev) => ({
        ...prev,
        addresses: [data.address, ...prev.addresses],
      }));
      setAddrLine1("");
      setAddrPin("");
      toast({ title: "Address saved", tone: "success" });
    } finally {
      setAddingAddr(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    const res = await fetch(`/api/v1/account/addresses?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setAccount((prev) => ({
        ...prev,
        addresses: prev.addresses.filter((a) => a.id !== id),
      }));
      toast({ title: "Address removed", tone: "info" });
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 px-4 py-8 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-gray-900">
            My Account
          </h1>
          <p className="text-sm text-gray-500">
            {account.user.email} · {orders.length} orders placed
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Profile & Saved Addresses */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-3xl border border-gray-200 bg-white p-6">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              <User className="h-4 w-4 text-[#d92323]" aria-hidden="true" />
              Profile Settings
            </h2>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-gray-700">Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-gray-700">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile}
                className="h-10 rounded-xl bg-gray-900 px-4 text-xs font-bold text-white hover:bg-gray-800 cursor-pointer"
              >
                {savingProfile ? "Saving..." : "Save Profile"}
              </button>
            </form>
          </div>

          <div className="rounded-3xl border border-gray-200 bg-white p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              <MapPin className="h-4 w-4 text-[#d92323]" aria-hidden="true" />
              Saved Addresses ({account.addresses.length})
            </h2>

            {account.addresses.length > 0 && (
              <ul className="space-y-2">
                {account.addresses.map((addr) => (
                  <li
                    key={addr.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-gray-900">{addr.label}</p>
                      <p className="text-gray-600">
                        {addr.line1}, {addr.city} {addr.postalCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr.id)}
                      aria-label={`Delete ${addr.label} address`}
                      className="text-gray-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddAddress} className="space-y-2.5 border-t border-gray-100 pt-3">
              <p className="text-xs font-bold text-gray-700">Add New Address</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label (Home/Work)"
                  className="h-9 rounded-xl border border-gray-200 px-3 text-xs"
                />
                <input
                  required
                  value={addrPin}
                  onChange={(e) => setAddrPin(e.target.value)}
                  placeholder="Postal Code"
                  className="h-9 rounded-xl border border-gray-200 px-3 text-xs"
                />
              </div>
              <input
                required
                value={addrLine1}
                onChange={(e) => setAddrLine1(e.target.value)}
                placeholder="Street, Flat, Building"
                className="h-9 w-full rounded-xl border border-gray-200 px-3 text-xs"
              />
              <div className="flex gap-2">
                <input
                  required
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  placeholder="City"
                  className="h-9 flex-1 rounded-xl border border-gray-200 px-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={addingAddr}
                  className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Previous Orders */}
        <div className="rounded-3xl border border-gray-200 bg-white p-6 lg:col-span-7">
          <h2 className="mb-4 text-base font-extrabold text-gray-900">
            Order History
          </h2>
          {orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-gray-200 py-14 text-center">
              <p className="text-sm font-bold text-gray-900">No orders yet</p>
              <Link
                href="/menu"
                className="mt-3 inline-flex h-9 items-center rounded-xl bg-[#d92323] px-4 text-xs font-bold text-white"
              >
                Explore Menu
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {orders.map((ord) => (
                <li
                  key={ord.id}
                  className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-gray-900">
                        {ord.orderNumber}
                      </span>
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-bold capitalize text-gray-800">
                        {ord.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {formatDateTime(ord.createdAtIso)} ·{" "}
                      {ord.items.map((i) => `${i.quantity}× ${i.dishName}`).join(", ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="tabular-nums font-mono text-sm font-extrabold text-gray-900">
                      {formatMoney(ord.totalMinor, currency, countryCode)}
                    </span>
                    <Link
                      href={`/orders/${encodeURIComponent(ord.orderNumber)}`}
                      className="rounded-xl bg-[#d92323] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#b91c1c]"
                    >
                      Order Details
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {paymentHistory.length > 0 && (
            <div className="mt-8 border-t border-gray-200 pt-6">
              <h2 className="mb-3 text-base font-extrabold text-gray-900">
                Payment History
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      <th className="py-2 pr-3">Order</th>
                      <th className="py-2 pr-3">Method</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {paymentHistory.map((p) => (
                      <tr key={p.orderId}>
                        <td className="py-2.5 pr-3 font-mono font-bold text-gray-900">
                          {p.orderNumber}
                        </td>
                        <td className="py-2.5 pr-3 capitalize text-gray-600">
                          {p.paymentMethod.replaceAll("_", " ")}
                        </td>
                        <td className="py-2.5 pr-3 capitalize text-gray-700">
                          {p.paymentStatus.replaceAll("_", " ")}
                        </td>
                        <td className="py-2.5 pr-3 text-gray-500">
                          {formatDateTime(p.createdAtIso)}
                        </td>
                        <td className="py-2.5 text-right tabular-nums font-mono font-bold text-gray-900">
                          {formatMoney(p.amountMinor, currency, countryCode)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
