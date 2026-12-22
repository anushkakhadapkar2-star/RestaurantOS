"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/date-format";
import { formatMoney } from "@/modules/tenancy/currency";

export interface AdminPaymentReportDTO {
  id: string;
  orderId: string | null;
  tableSessionId: string | null;
  provider: string;
  providerTransactionId: string | null;
  method: string;
  paymentChannel: string | null;
  receiptNumber: string | null;
  amountMinor: number;
  refundedAmountMinor: number;
  currency: string;
  status: string;
  createdAtIso: string;
}

export function AdminReportsView({
  initialPayments,
  currency,
  countryCode,
}: {
  initialPayments: AdminPaymentReportDTO[];
  currency: string;
  countryCode: string;
}) {
  const [search, setSearch] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialPayments;
    return initialPayments.filter(
      (p) =>
        (p.receiptNumber?.toLowerCase().includes(q) ?? false) ||
        (p.providerTransactionId?.toLowerCase().includes(q) ?? false) ||
        p.provider.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        p.status.toLowerCase().includes(q)
    );
  }, [initialPayments, search]);

  const paidTotalMinor = initialPayments
    .filter((p) => p.status === "paid" || p.status === "partially_refunded")
    .reduce((s, p) => s + (p.amountMinor - p.refundedAmountMinor), 0);
  const refundedTotalMinor = initialPayments.reduce((s, p) => s + p.refundedAmountMinor, 0);
  const pendingCount = initialPayments.filter((p) => p.status === "pending" || p.status === "unpaid").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Payment &amp; Settlement Reports
          </h2>
          <p className="text-xs text-gray-500">
            Complete financial transaction ledger across counter POS, Cash on Delivery, and online gateways.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400"
            aria-hidden="true"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter receipt, UTR, method..."
            className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Net Collected</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-emerald-700">
              {formatMoney(paidTotalMinor, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Refunds Issued</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-rose-700">
              {formatMoney(refundedTotalMinor, currency, countryCode)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold text-gray-500">Pending Collections</p>
            <p className="mt-1 tabular-nums font-mono text-xl font-extrabold text-amber-700">
              {pendingCount}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-500">
              No payment transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3">Receipt / Txn ID</th>
                    <th className="px-4 py-3">Provider &amp; Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Refunded</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3.5">
                        <p className="font-mono font-bold text-gray-900">
                          {p.receiptNumber || p.providerTransactionId || p.id.slice(0, 8)}
                        </p>
                        {p.receiptNumber && p.providerTransactionId && (
                          <p className="font-mono text-[11px] text-gray-400">
                            {p.providerTransactionId}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 capitalize text-gray-700">
                        {p.provider.replaceAll("_", " ")} ·{" "}
                        {(p.paymentChannel || p.method).replaceAll("_", " ")}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono font-bold text-gray-900">
                        {formatMoney(p.amountMinor, p.currency, countryCode)}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-rose-700">
                        {p.refundedAmountMinor > 0
                          ? formatMoney(p.refundedAmountMinor, p.currency, countryCode)
                          : "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={
                            p.status === "paid"
                              ? "success"
                              : p.status === "failed" || p.status === "refunded"
                                ? "danger"
                                : "warning"
                          }
                          className="capitalize"
                        >
                          {p.status.replaceAll("_", " ")}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-gray-500">
                        {formatDateTime(p.createdAtIso)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
