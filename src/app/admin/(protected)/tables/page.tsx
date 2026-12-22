import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminTablesView } from "@/components/admin/admin-tables-view";
import { getCustomerAppUrl } from "@/lib/surface";
import { requireStaffSession } from "@/modules/auth/session";
import { hasPermission } from "@/modules/rbac/permissions";
import { listTablesWithStatus } from "@/modules/tables/service";

export const metadata: Metadata = {
  title: "Tables & QR — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminTablesPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "tables:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot inspect dining tables.
      </div>
    );
  }

  const tables = await listTablesWithStatus(staff.tenant.restaurantId, true);

  return (
    <AdminTablesView
      initialTables={tables}
      canWrite={hasPermission(staff.role, "tables:write_rotate_qr")}
      customerUrl={getCustomerAppUrl()}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
