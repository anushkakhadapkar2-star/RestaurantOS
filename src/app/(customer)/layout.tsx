import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { getAppSurface } from "@/lib/surface";
import { getAuthContext } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function CustomerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (getAppSurface() !== "customer") {
    notFound();
  }

  const hdrs = await headers();
  const [storefront, authCtx] = await Promise.all([
    getPublicStorefrontData(hdrs.get("host"), false),
    getAuthContext(hdrs),
  ]);

  return (
    <CustomerShell
      storefront={storefront}
      user={
        authCtx.user
          ? {
              id: authCtx.user.id,
              name: authCtx.user.name,
              email: authCtx.user.email,
            }
          : null
      }
    >
      {children}
    </CustomerShell>
  );
}
