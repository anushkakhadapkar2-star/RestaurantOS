import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminSettingsView } from "@/components/admin/admin-settings-view";
import { requireStaffSession } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";
import { getAdminPaymentGatewayConfig } from "@/modules/payments/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Settings — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "settings:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot view store settings.
      </div>
    );
  }

  const [data, gateway] = await Promise.all([
    getPublicStorefrontData(hdrs.get("host"), true),
    getAdminPaymentGatewayConfig(staff.tenant.restaurantId),
  ]);

  return (
    <AdminSettingsView
      initialData={data}
      initialPaymentGateway={gateway}
      canWriteGeneral={hasPermission(staff.role, "settings:write_general")}
    />
  );
}
