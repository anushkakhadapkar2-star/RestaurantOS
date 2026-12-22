import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminOverviewView } from "@/components/admin/admin-overview-view";
import { getAdminOverviewAnalytics } from "@/modules/analytics/service";
import { requireStaffSession } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Admin Dashboard",
};

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (staff.role === "delivery_partner") {
    redirect("/delivery-partner");
  }
  if (!hasPermission(staff.role, "analytics:read")) {
    redirect("/orders");
  }
  const [overview, storefront] = await Promise.all([
    getAdminOverviewAnalytics(staff.tenant.restaurantId, "today"),
    getPublicStorefrontData(hdrs.get("host"), true),
  ]);

  return (
    <AdminOverviewView
      initialData={overview}
      currency={storefront.restaurant.currency}
      countryCode={storefront.restaurant.countryCode}
      restaurantName={storefront.restaurant.name}
    />
  );
}
