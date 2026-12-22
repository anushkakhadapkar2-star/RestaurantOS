import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DishDetailView } from "@/components/customer/dish-detail-view";
import { getPublicDishBySlug } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const { dish } = await getPublicDishBySlug(slug);
    return { title: dish.name };
  } catch {
    return { title: "Dish" };
  }
}

export default async function CustomerDishDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const hdrs = await headers();
  let result: Awaited<ReturnType<typeof getPublicDishBySlug>> | null = null;
  try {
    result = await getPublicDishBySlug(slug, hdrs.get("host"));
  } catch {
    notFound();
  }

  return <DishDetailView storefront={result.storefront} dish={result.dish} />;
}
