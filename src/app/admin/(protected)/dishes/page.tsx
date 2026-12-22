import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminDishesView } from "@/components/admin/admin-dishes-view";
import { requireStaffSession } from "@/modules/auth/session";
import { getPublicStorefrontData } from "@/modules/catalog/service";

export const metadata: Metadata = {
  title: "Dishes — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminDishesPage() {
  const hdrs = await headers();
  await requireStaffSession("menu:read_hidden", hdrs);
  const storefront = await getPublicStorefrontData(hdrs.get("host"), true);

  return (
    <AdminDishesView
      initialDishes={storefront.dishes}
      initialCategories={storefront.categories}
      currency={storefront.restaurant.currency}
      countryCode={storefront.restaurant.countryCode}
    />
  );
}
