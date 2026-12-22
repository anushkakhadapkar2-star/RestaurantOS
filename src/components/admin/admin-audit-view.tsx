"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/date-format";

export interface AdminAuditLogRowDTO {
  id: string;
  action: string;
  actorRole: string | null;
  actorUserId: string | null;
  resourceType: string;
  resourceId: string | null;
  metadata: unknown;
  createdAtIso: string;
}

export function AdminAuditView({ initialLogs }: { initialLogs: AdminAuditLogRowDTO[] }) {
  const [search, setSearch] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initialLogs;
    return initialLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.resourceType.toLowerCase().includes(q) ||
        (l.actorRole?.toLowerCase().includes(q) ?? false)
    );
  }, [initialLogs, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900">
            Security &amp; Operations Audit Trail ({initialLogs.length})
          </h2>
          <p className="text-xs text-gray-500">
            Append-only PostgreSQL audit logs enforced by role-level immutability privileges.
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
            placeholder="Filter action, role, resource..."
            className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-500">No audit entries match.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-5 py-3">Action</th>
                    <th className="px-4 py-3">Actor Role</th>
                    <th className="px-4 py-3">Resource</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-5 py-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50">
                      <td className="px-5 py-3 font-mono font-bold text-gray-900">{log.action}</td>
                      <td className="px-4 py-3">
                        <Badge variant="neutral" className="capitalize">
                          {(log.actorRole || "system").replaceAll("_", " ")}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        <span className="font-semibold">{log.resourceType}</span>
                        {log.resourceId && (
                          <span className="ml-1 font-mono text-[11px] text-gray-400">
                            {log.resourceId.slice(0, 8)}
                          </span>
                        )}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 font-mono text-[11px] text-gray-500">
                        {log.metadata ? JSON.stringify(log.metadata) : "—"}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-gray-500">
                        {formatDateTime(log.createdAtIso)}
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
