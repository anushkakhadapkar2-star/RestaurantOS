import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminPosView } from "@/components/admin/admin-pos-view";
import { requireStaffSession } from "@/modules/auth/session";
import { listPosTablesSummary } from "@/modules/pos/service";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Counter POS — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminPosPage({
  searchParams,
}: {
  searchParams: Promise<{ table?: string }>;
}) {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "tables:pos_collect")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot collect POS payments.
      </div>
    );
  }

  const sp = await searchParams;
  const tables = await listPosTablesSummary(staff.tenant.restaurantId, staff.role);

  return (
    <AdminPosView
      initialTables={tables}
      initialSelectedId={sp.table ?? null}
      currency={staff.tenant.currency}
      countryCode={staff.tenant.countryCode}
    />
  );
}
