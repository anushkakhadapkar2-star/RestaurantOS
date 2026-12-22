import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminPayrollView } from "@/components/admin/admin-payroll-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listOrPreviewPayroll } from "@/modules/payroll/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Payroll — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminPayrollPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "payroll:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot access payroll records.
      </div>
    );
  }

  const now = new Date();
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: staff.tenant.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [yrStr, moStr] = ymd.split("-");
  const year = Number(yrStr);
  const month = Number(moStr);

  const records = await listOrPreviewPayroll(staff.tenant.restaurantId, year, month, staff.role);

  return (
    <AdminPayrollView
      initialRecords={records}
      initialYear={year}
      initialMonth={month}
      canWrite={hasPermission(staff.role, "payroll:write")}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
