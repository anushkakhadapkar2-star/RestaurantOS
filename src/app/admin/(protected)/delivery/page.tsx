import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminDeliveryView } from "@/components/admin/admin-delivery-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listAdminOrders } from "@/modules/orders/service";
import { listAdminStaff } from "@/modules/staff/service";

export const metadata: Metadata = {
  title: "Delivery — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminDeliveryPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession("order:fulfill_handoff", hdrs);
  const [orders, team] = await Promise.all([
    listAdminOrders(staff.tenant.restaurantId, { orderType: "delivery" }),
    listAdminStaff(staff.tenant.restaurantId, false),
  ]);

  return (
    <AdminDeliveryView
      initialOrders={orders}
      staff={team}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
