import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminCustomersView } from "@/components/admin/admin-customers-view";
import { listAdminCustomers } from "@/modules/analytics/service";
import { requireStaffSession } from "@/modules/auth/session";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Customers — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "customers:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot inspect customer records.
      </div>
    );
  }

  const customers = await listAdminCustomers(staff.tenant.restaurantId);

  return (
    <AdminCustomersView
      initialCustomers={customers}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
