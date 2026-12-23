"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Send, Sparkles, X } from "lucide-react";
import { DietaryMark } from "@/components/customer/dietary-toggle-filter";

interface RecommendedDish {
  id: string;
  slug: string;
  name: string;
  isVeg: boolean;
  priceFormatted: string;
}

interface ActionLink {
  label: string;
  href: string;
}

const QUICK_PROMPTS = [
  "Best veg starters?",
  "Spicy chicken dishes?",
  "Meal under ₹400?",
  "What is my order status?",
];

export function AiMenuAssistant({ restaurantName }: { restaurantName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const [question, setQuestion] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [reply, setReply] = React.useState<string | null>(null);
  const [dishes, setDishes] = React.useState<RecommendedDish[]>([]);
  const [actionLink, setActionLink] = React.useState<ActionLink | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const currentOrderNumber = React.useMemo(() => {
    const match = pathname?.match(/^\/orders\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : undefined;
  }, [pathname]);

  const ask = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;
    setQuestion(trimmed);
    setLoading(true);
    setError(null);
    setActionLink(null);
    try {
      const res = await fetch("/api/v1/ai/menu-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed, currentOrderNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not answer that right now.");
        return;
      }
      setReply(data.reply ?? "");
      setDishes(Array.isArray(data.recommendedDishes) ? data.recommendedDishes : []);
      setActionLink(data.actionLink ?? null);
    } catch {
      setError("Network error while asking the assistant.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open && (
        <div
          role="dialog"
          aria-label={`${restaurantName} AI Assistant`}
          className="animate-modal-in mb-3 w-[340px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between bg-[#141416] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#d92323]">
                <Sparkles className="h-3.5 w-3.5 text-[#ffbc0d]" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-extrabold">{restaurantName} AI</p>
                <p className="text-[11px] text-gray-400">Order status, info &amp; dish ideas</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI Assistant"
              className="pressable rounded-lg p-1 text-gray-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3 p-4">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={loading}
                  onClick={() => ask(p)}
                  className="pressable rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:border-[#d92323]/40 hover:bg-rose-50 hover:text-[#d92323] disabled:opacity-50 cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>

            {error && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </p>
            )}

            {loading && (
              <div className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5 text-xs font-medium text-gray-500">
                Checking your request…
              </div>
            )}

            {!loading && reply && (
              <div className="space-y-2.5 rounded-xl border border-gray-100 bg-gray-50 p-3">
                <p className="text-xs leading-relaxed text-gray-800">{reply}</p>
                {actionLink && (
                  <Link
                    href={actionLink.href}
                    onClick={() => setOpen(false)}
                    className="pressable inline-flex items-center gap-1.5 rounded-lg bg-[#d92323] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#b91c1c]"
                  >
                    <span>{actionLink.label}</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                )}
                {dishes.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {dishes.map((dish) => (
                      <Link
                        key={dish.id}
                        href={`/dishes/${dish.slug}`}
                        onClick={() => setOpen(false)}
                        className="pressable flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs hover:border-[#d92323]/40"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 font-bold text-gray-900">
                          <DietaryMark isVeg={dish.isVeg} size="sm" />
                          <span className="truncate">{dish.name}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-[#d92323]">
                          {dish.priceFormatted}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(question);
              }}
              className="flex items-center gap-2"
            >
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask order status, hours, or dishes..."
                className="h-9 flex-1 rounded-xl border border-gray-200 px-3 text-xs focus:border-[#d92323] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                aria-label="Send question"
                className="pressable inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#d92323] text-white hover:bg-[#b91c1c] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open AI Assistant"
        aria-expanded={open}
        className="pressable inline-flex h-11 items-center gap-2 rounded-full bg-[#141416] px-4 text-xs font-bold text-white shadow-lg ring-1 ring-white/10 hover:bg-gray-900 cursor-pointer"
      >
        <Sparkles className="h-4 w-4 text-[#ffbc0d]" aria-hidden="true" />
        <span>Ask Menu AI</span>
      </button>
    </div>
  );
}
