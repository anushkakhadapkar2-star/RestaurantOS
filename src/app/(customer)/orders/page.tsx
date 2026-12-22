import type { Metadata } from "next";
import { headers } from "next/headers";
import { OrdersHubView } from "@/components/customer/orders-hub-view";
import { getAuthContext } from "@/modules/auth/session";
import { listCustomerOrders } from "@/modules/orders/service";

export const metadata: Metadata = {
  title: "Track Order",
};

export const dynamic = "force-dynamic";

export default async function CustomerOrdersPage() {
  const hdrs = await headers();
  const authCtx = await getAuthContext(hdrs);

  const accountOrders = authCtx.user
    ? await listCustomerOrders(authCtx.tenant.restaurantId, authCtx.user.id)
    : [];

  return (
    <OrdersHubView
      accountOrders={accountOrders}
      currency={authCtx.tenant.currency}
      countryCode={authCtx.tenant.countryCode}
      isAuthenticated={Boolean(authCtx.user)}
    />
  );
}
