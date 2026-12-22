import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminAuditView } from "@/components/admin/admin-audit-view";
import { listAdminAuditLogs } from "@/modules/analytics/service";
import { requireStaffSession } from "@/modules/auth/session";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Audit Logs — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "audit:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot inspect audit logs.
      </div>
    );
  }

  const logs = await listAdminAuditLogs(staff.tenant.restaurantId);

  return <AdminAuditView initialLogs={logs} />;
}
