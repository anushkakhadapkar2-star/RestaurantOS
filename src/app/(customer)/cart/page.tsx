import type { Metadata } from "next";
import { headers } from "next/headers";
import { CartPageView } from "@/components/customer/cart-page-view";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Cart",
};

export const dynamic = "force-dynamic";

export default async function CustomerCartPage() {
  const hdrs = await headers();
  const storefront = await getPublicStorefrontData(hdrs.get("host"), false);
  return <CartPageView storefront={storefront} />;
}
