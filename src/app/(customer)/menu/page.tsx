import * as React from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { MenuView } from "@/components/customer/menu-view";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Menu",
};

export const dynamic = "force-dynamic";

export default async function CustomerMenuPage() {
  const hdrs = await headers();
  const storefront = await getPublicStorefrontData(hdrs.get("host"), false);

  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:px-10">
          <div className="h-64 animate-pulse rounded-2xl bg-gray-200" />
        </div>
      }
    >
      <MenuView storefront={storefront} />
    </React.Suspense>
  );
}
