import type { Metadata } from "next";
import { headers } from "next/headers";
import { ReserveTableView } from "@/components/customer/reserve-table-view";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Reserve a Table",
};

export const dynamic = "force-dynamic";

export default async function ReserveTablePage() {
  const hdrs = await headers();
  const storefront = await getPublicStorefrontData(hdrs.get("host"), false);
  return <ReserveTableView storefront={storefront} />;
}
