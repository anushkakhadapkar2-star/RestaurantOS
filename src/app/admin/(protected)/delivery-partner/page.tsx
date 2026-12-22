import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminDeliveryPartnerView } from "@/components/admin/admin-delivery-partner-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listPartnerAssignedDeliveries } from "@/modules/delivery/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Delivery Partner Workspace — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminDeliveryPartnerPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "delivery:partner_workspace")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot access the delivery partner workspace.
      </div>
    );
  }

  const assignments = await listPartnerAssignedDeliveries(
    staff.tenant.restaurantId,
    staff.memberId,
    staff.role
  );

  return (
    <AdminDeliveryPartnerView
      initialAssignments={assignments}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
