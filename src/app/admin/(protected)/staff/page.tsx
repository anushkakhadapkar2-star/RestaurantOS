import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminStaffView } from "@/components/admin/admin-staff-view";
import { requireStaffSession } from "@/modules/auth/session";
import { hasPermission } from "@/modules/rbac/permissions";
import { listAdminStaff } from "@/modules/staff/service";

export const metadata: Metadata = {
  title: "Staff — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminStaffPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "staff:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) does not have permission to view team management.
      </div>
    );
  }
  const members = await listAdminStaff(staff.tenant.restaurantId);
  return (
    <AdminStaffView
      initialStaff={members}
      actorRole={staff.role}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
