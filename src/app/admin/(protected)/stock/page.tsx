import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminStockView } from "@/components/admin/admin-stock-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listInventorySnapshot } from "@/modules/inventory/service";

export const metadata: Metadata = {
  title: "Stock — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminStockPage() {
  const hdrs = await headers();
  const staff = await requireStaffSession("inventory:read", hdrs);
  const inventory = await listInventorySnapshot(staff.tenant.restaurantId);

  return (
    <AdminStockView
      initialItems={inventory.items}
      initialMovements={inventory.movements}
    />
  );
}
