import type { Metadata } from "next";
import { headers } from "next/headers";
import { CheckoutView } from "@/components/customer/checkout-view";
import { getCustomerAccount } from "@/modules/account/service";
import { getAuthContext } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Checkout",
};

export const dynamic = "force-dynamic";

export default async function CustomerCheckoutPage() {
  const hdrs = await headers();
  const [storefront, authCtx] = await Promise.all([
    getPublicStorefrontData(hdrs.get("host"), false),
    getAuthContext(hdrs),
  ]);

  let savedAddresses: Awaited<ReturnType<typeof getCustomerAccount>>["addresses"] = [];
  if (authCtx.user) {
    try {
      const account = await getCustomerAccount(
        authCtx.tenant.restaurantId,
        authCtx.user.id
      );
      savedAddresses = account.addresses;
    } catch {
      savedAddresses = [];
    }
  }

  return (
    <CheckoutView
      storefront={storefront}
      initialUser={authCtx.user}
      savedAddresses={savedAddresses}
    />
  );
}
