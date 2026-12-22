import type { Metadata } from "next";
import { headers } from "next/headers";
import { HomeView } from "@/components/customer/home-view";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Ashish Kitchen — Authentic Indian Kitchen · Order Online",
};

export const dynamic = "force-dynamic";

export default async function CustomerHomePage() {
  const hdrs = await headers();
  const storefront = await getPublicStorefrontData(hdrs.get("host"), false);
  return <HomeView storefront={storefront} />;
}
