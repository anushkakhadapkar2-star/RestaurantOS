import type { FulfillmentMode } from "@/components/customer/cart-provider";
import type { PublicCategoryDTO, PublicDishDTO } from "@/modules/catalog/service";

export interface FulfillmentMenuMeta {
  title: string;
  badge: string;
  subtitle: string;
}

export const FULFILLMENT_MENU_META: Record<FulfillmentMode, FulfillmentMenuMeta> = {
  dine_in: {
    title: "Dine-in Menu",
    badge: "Full Table Experience",
    subtitle: "Complete fresh-from-tandoor menu with hot breads, plated curries, drinks & desserts.",
  },
  takeaway: {
    title: "Takeaway Menu",
    badge: "Express Pickup",
    subtitle: "Quick-prep, easy-to-carry dishes packed hot for fast counter pickup.",
  },
  delivery: {
    title: "Delivery Menu",
    badge: "Travel-Friendly",
    subtitle: "Sealed, heat-retaining dishes curated to arrive fresh at your doorstep.",
  },
};

export function isDishAvailableForMode(
  dish: PublicDishDTO,
  mode: FulfillmentMode
): boolean {
  const tags = (dish.dietaryTags ?? []).map((t) => t.toLowerCase());
  const nameLower = dish.name.toLowerCase();

  // Explicit admin tag overrides when present
  if (tags.includes("dine_in_only")) return mode === "dine_in";
  if (tags.includes("takeaway_only")) return mode === "takeaway";
  if (tags.includes("delivery_only")) return mode === "delivery";

  if (mode === "dine_in") {
    return true;
  }

  if (mode === "takeaway") {
    // Express pickup: fast prep (<= 20 mins) and skip open-cup chilled drinks
    if (nameLower.includes("lassi")) return false;
    return dish.prepMinutes <= 20;
  }

  // delivery: skip items that lose texture/heat quickly in transit
  if (nameLower.includes("naan") || nameLower.includes("gulab jamun")) {
    return false;
  }
  return true;
}

export function filterDishesByMode(
  dishes: PublicDishDTO[],
  mode: FulfillmentMode
): PublicDishDTO[] {
  return dishes.filter((d) => isDishAvailableForMode(d, mode));
}

export function filterCategoriesByDishes(
  categories: PublicCategoryDTO[],
  dishes: PublicDishDTO[]
): PublicCategoryDTO[] {
  const activeIds = new Set(dishes.map((d) => d.categoryId));
  return categories.filter((c) => activeIds.has(c.id));
}
