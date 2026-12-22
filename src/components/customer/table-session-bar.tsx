"use client";

import * as React from "react";
import { CheckCircle2, Receipt, Sparkles, Utensils, X } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useRealtimeRoom } from "@/lib/realtime-client";
import { formatMoney } from "@/modules/tenancy/currency";
import { useCart } from "./cart-provider";

interface ValidatedTableResponse {
  table: {
    id: string;
    tableNumber: string;
    label: string | null;
    zone: string;
    capacity: number;
    status: string;
  };
  activeSession: {
    id: string;
    sessionCode: string;
    status: string;
    guestName: string | null;
    totalAmountMinor: number;
    paidAmountMinor: number;
    outstandingMinor: number;
    billRequestedAtIso: string | null;
    settledAtIso: string | null;
    thankYouShownAtIso: string | null;
  } | null;
  recentSettledSession: {
    id: string;
    sessionCode: string;
    settledAtIso: string;
    thankYouShownAtIso: string | null;
    totalAmountMinor: number;
  } | null;
}

export function TableSessionBar({
  currency,
  countryCode,
}: {
  currency: string;
  countryCode: string;
}) {
  const { toast } = useToast();
  const { tableContext, setTableContext } = useCart();
  const [info, setInfo] = React.useState<ValidatedTableResponse | null>(null);
  const [requestingBill, setRequestingBill] = React.useState(false);
  const [thankYouData, setThankYouData] = React.useState<{
    sessionId: string;
    tableNumber: string;
    title: string;
    message: string;
    receiptNumber?: string | null;
  } | null>(null);

  const validateTable = React.useCallback(async () => {
    if (!tableContext?.tableNumber) {
      setInfo(null);
      return;
    }
    try {
      const res = await fetch("/api/v1/tables/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableNumber: tableContext.tableNumber,
          qrToken: tableContext.qrToken ?? undefined,
          diningTableId: tableContext.diningTableId ?? undefined,
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as ValidatedTableResponse;
      setInfo(data);
      if (data.table.id !== tableContext.diningTableId) {
        setTableContext({
          ...tableContext,
          diningTableId: data.table.id,
          tableNumber: data.table.tableNumber,
        });
      }
      if (data.recentSettledSession && !data.recentSettledSession.thankYouShownAtIso) {
        setThankYouData({
          sessionId: data.recentSettledSession.id,
          tableNumber: data.table.tableNumber,
          title: "Thank you for visiting!",
          message:
            "Your table bill is settled in full. Thank you for dining with us!",
        });
      }
    } catch {
      // Ignore transient lookup issues
    }
  }, [tableContext, setTableContext]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      void validateTable();
    }, 0);
    return () => clearTimeout(timer);
  }, [validateTable]);

  const activeSessionId = info?.activeSession?.id ?? null;

  useRealtimeRoom({
    surface: "customer",
    room: activeSessionId ? { kind: "table_session", tableSessionId: activeSessionId } : null,
    enabled: Boolean(activeSessionId),
    events: {
      "table:bill_requested": () => validateTable(),
      "table:payment_updated": () => validateTable(),
      "table:settled_thank_you": (payload) => {
        setThankYouData({
          sessionId: String(payload.tableSessionId || activeSessionId || ""),
          tableNumber: String(payload.tableNumber || tableContext?.tableNumber || ""),
          title: String(payload.title || "Thank you for visiting!"),
          message: String(
            payload.message ||
              "We appreciate your visit. Thank you for dining with us!"
          ),
          receiptNumber:
            typeof payload.receiptNumber === "string" ? payload.receiptNumber : null,
        });
        validateTable();
      },
    },
  });

  React.useEffect(() => {
    if (!thankYouData) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setThankYouData(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [thankYouData]);

  const handleRequestBill = async () => {
    if (!info?.activeSession) return;
    setRequestingBill(true);
    try {
      const res = await fetch("/api/v1/tables/request-bill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: info.activeSession.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Could not request bill", description: data.error, tone: "error" });
        return;
      }
      toast({
        title: `Final bill requested for Table ${info.table.tableNumber}`,
        description: "Our cashier has received your table bill request.",
        tone: "success",
      });
      await validateTable();
    } finally {
      setRequestingBill(false);
    }
  };

  const handleAckThankYou = async () => {
    if (thankYouData?.sessionId) {
      await fetch("/api/v1/tables/thank-you-ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: thankYouData.sessionId }),
      }).catch(() => {});
    }
    setThankYouData(null);
    setTableContext(null);
  };

  if (!tableContext && !thankYouData) return null;

  const sess = info?.activeSession;

  return (
    <>
      {tableContext && (
        <div className="border-b border-amber-200 bg-amber-50/95">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6 lg:px-10">
            <div className="flex flex-wrap items-center gap-2 text-amber-950">
              <Utensils className="h-3.5 w-3.5 text-[#d92323]" aria-hidden="true" />
              <span className="font-extrabold">
                Dine-In Table {info?.table.tableNumber ?? tableContext.tableNumber}
              </span>
              {info?.table.zone && (
                <span className="text-amber-800">({info.table.zone})</span>
              )}
              {sess && (
                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold text-gray-900 shadow-2xs">
                  Running Bill:{" "}
                  {formatMoney(sess.outstandingMinor, currency, countryCode)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {sess && sess.outstandingMinor > 0 && !sess.billRequestedAtIso && (
                <button
                  type="button"
                  disabled={requestingBill}
                  onClick={handleRequestBill}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#d92323] px-3 font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  {requestingBill ? "Requesting..." : "Request Final Bill"}
                </button>
              )}
              {sess?.billRequestedAtIso && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Bill Requested
                </span>
              )}
              {!sess && (
                <button
                  type="button"
                  onClick={() => setTableContext(null)}
                  aria-label="Clear selected table"
                  className="rounded-lg p-1 text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {thankYouData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4"
          role="dialog"
          aria-modal="true"
          aria-label={thankYouData.title}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <Sparkles className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-extrabold text-gray-900">{thankYouData.title}</h2>
            <p className="text-sm text-gray-600">{thankYouData.message}</p>
            {thankYouData.receiptNumber && (
              <p className="rounded-xl bg-gray-50 py-2 font-mono text-xs font-bold text-gray-800">
                Receipt: {thankYouData.receiptNumber}
              </p>
            )}
            <button
              type="button"
              onClick={handleAckThankYou}
              className="h-11 w-full rounded-xl bg-[#d92323] text-sm font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
