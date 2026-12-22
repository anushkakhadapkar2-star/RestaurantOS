import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminCouponsView } from "@/components/admin/admin-coupons-view";
import { requireStaffSession } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";
import { listAdminCoupons } from "@/modules/coupons/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Coupons — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminCouponsPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "coupons:read_admin")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot manage promotional coupons.
      </div>
    );
  }
  const [coupons, storefront] = await Promise.all([
    listAdminCoupons(staff.tenant.restaurantId),
    getPublicStorefrontData(hdrs.get("host"), true),
  ]);

  return (
    <AdminCouponsView
      initialCoupons={coupons}
      dishes={storefront.dishes.map((d) => ({ id: d.id, name: d.name }))}
      categories={storefront.categories.map((c) => ({ id: c.id, name: c.name }))}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
