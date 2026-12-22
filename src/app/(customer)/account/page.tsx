import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { CustomerAccountView } from "@/components/customer/customer-auth-views";
import { getCustomerAccount } from "@/modules/account/service";
import { getAuthContext } from "@/modules/auth/session";
import { listCustomerOrders } from "@/modules/orders/service";
import { listCustomerPaymentHistory } from "@/modules/payments/service";

export const metadata: Metadata = {
  title: "My Account",
};

export const dynamic = "force-dynamic";

export default async function CustomerAccountPage() {
  const hdrs = await headers();
  const ctx = await getAuthContext(hdrs);
  if (!ctx.user) {
    redirect("/login");
  }

  const [account, orders, paymentHistory] = await Promise.all([
    getCustomerAccount(ctx.tenant.restaurantId, ctx.user.id),
    listCustomerOrders(ctx.tenant.restaurantId, ctx.user.id),
    listCustomerPaymentHistory(ctx.tenant.restaurantId, ctx.user.id),
  ]);

  return (
    <CustomerAccountView
      initialAccount={account}
      orders={orders}
      paymentHistory={paymentHistory}
      currency={ctx.tenant.currency}
      countryCode={ctx.tenant.countryCode}
    />
  );
}
