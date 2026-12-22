"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/date-format";
import { formatMoney } from "@/modules/tenancy/currency";

export interface AdminCustomerRowDTO {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  totalOrders: number;
  totalSpentMinor: number;
  lastOrderAtIso: string | null;
  isBlocked: boolean;
  internalNotes: string | null;
  createdAtIso: string;
}

export function AdminCustomersView({
  initialCustomers,
  currency,
  countryCode,
}: {
  initialCustomers: AdminCustomerRowDTO[];
  currency: string;
  countryCode: string;
}) {
  const [search, setSearch] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialCustomers;
    return initialCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.email?.toLowerCase().includes(q) ?? false) ||
        (c.phone?.toLowerCase().includes(q) ?? false)
    );
  }, [initialCustomers, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Customers Directory ({initialCustomers.length})
          </h2>
          <p className="text-xs text-gray-500">
            Order frequency and lifetime spend aggregated across all dine-in, takeaway, and delivery orders.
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
            placeholder="Search name, email, phone..."
            className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-500">
              No matching customers found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3 text-right">Orders</th>
                    <th className="px-4 py-3 text-right">Total Spend</th>
                    <th className="px-4 py-3">Last Order</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3.5 font-bold text-gray-900">{c.name}</td>
                      <td className="px-4 py-3.5 text-gray-600">
                        {c.email && <p>{c.email}</p>}
                        {c.phone && <p className="text-[11px] text-gray-400">{c.phone}</p>}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono font-bold text-gray-900">
                        {c.totalOrders}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono font-extrabold text-gray-900">
                        {formatMoney(c.totalSpentMinor, currency, countryCode)}
                      </td>
                      <td className="px-4 py-3.5 text-gray-500">
                        {c.lastOrderAtIso ? formatDateTime(c.lastOrderAtIso) : "—"}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={c.isBlocked ? "danger" : "success"}>
                          {c.isBlocked ? "Blocked" : "Active"}
                        </Badge>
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
