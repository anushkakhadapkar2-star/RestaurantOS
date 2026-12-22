import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminOrdersView } from "@/components/admin/admin-orders-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listAdminOrders } from "@/modules/orders/service";

export const metadata: Metadata = {
  title: "Orders — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminOrdersPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession("order:read_tenant_all", hdrs);
  const orders = await listAdminOrders(staff.tenant.restaurantId);

  return (
    <AdminOrdersView
      initialOrders={orders}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
