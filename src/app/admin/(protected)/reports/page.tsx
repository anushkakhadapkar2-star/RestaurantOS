import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminReportsView } from "@/components/admin/admin-reports-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listAdminPaymentReports } from "@/modules/payments/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Payment Reports — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "reports:financial")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot inspect financial reports.
      </div>
    );
  }

  const payments = await listAdminPaymentReports(staff.tenant.restaurantId);

  return (
    <AdminReportsView
      initialPayments={payments}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
