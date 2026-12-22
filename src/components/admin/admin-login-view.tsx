"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Globe, Lock } from "lucide-react";

export function AdminLoginView({
  customerUrl,
  reasonError,
}: {
  customerUrl: string;
  reasonError?: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(reasonError ?? null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message || data.error || "Invalid email or password.");
        return;
      }

      // Verify staff membership on server before entering admin workspace
      const sessionRes = await fetch("/api/v1/admin/session", { cache: "no-store" });
      const sessionData = await sessionRes.json();
      if (!sessionData.authenticated || !sessionData.staff) {
        await fetch("/api/auth/sign-out", { method: "POST" });
        setError(
          "Access denied: this account is not an active restaurant staff member."
        );
        return;
      }

      router.push(sessionData.staff.role === "delivery_partner" ? "/delivery-partner" : "/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col justify-center bg-[#141416] px-4 py-12">
      <div className="mx-auto w-full max-w-md rounded-3xl border border-white/10 bg-white p-8 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d92323] text-sm font-extrabold text-white">
              SG
            </span>
            <div>
              <h1 className="text-lg font-extrabold text-gray-900">
                RestaurantOS Admin
              </h1>
              <p className="text-xs text-gray-500">Authorized staff console</p>
            </div>
          </div>

          <a
            href={customerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11px] font-bold text-gray-700 hover:border-[#d92323] hover:text-[#d92323]"
          >
            <Globe className="h-3 w-3" aria-hidden="true" />
            View Website
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-bold text-gray-700">
              Staff Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@spicegarden.in"
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-gray-700">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm focus:border-[#d92323] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d92323]/30"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#d92323] text-sm font-bold text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {loading ? "Signing in..." : "Sign In to Admin"}
          </button>
        </form>
      </div>
    </div>
  );
}
