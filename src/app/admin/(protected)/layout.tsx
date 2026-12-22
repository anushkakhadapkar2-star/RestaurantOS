import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { getAppSurface, getCustomerAppUrl } from "@/lib/surface";
import { getAuthContext } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (getAppSurface() !== "admin") {
    notFound();
  }

  const hdrs = await headers();
  const authCtx = await getAuthContext(hdrs);
  if (!authCtx.user || !authCtx.staffMember || !authCtx.staffMember.isActive) {
    redirect("/login");
  }

  const storefront = await getPublicStorefrontData(hdrs.get("host"), true);

  return (
    <AdminShell
      restaurant={{
        name: storefront.restaurant.name,
        city: storefront.restaurant.city,
        currency: storefront.restaurant.currency,
        countryCode: storefront.restaurant.countryCode,
        isOpenNow: storefront.restaurant.isOpenNow,
        acceptingOrders: storefront.settings.acceptingOrders,
      }}
      user={{
        id: authCtx.user.id,
        name: authCtx.user.name,
        email: authCtx.user.email,
        role: authCtx.staffMember.role,
      }}
      customerUrl={getCustomerAppUrl()}
    >
      {children}
    </AdminShell>
  );
}
