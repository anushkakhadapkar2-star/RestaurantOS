export type DietaryFilter = "all" | "veg" | "non_veg";

/**
 * Returns true if a dish carries a vegetarian or vegan dietary tag.
 */
export function isDishVeg(dish: { dietaryTags: readonly string[] }): boolean {
  return dish.dietaryTags.includes("vegetarian") || dish.dietaryTags.includes("vegan");
}

/**
 * Checks whether a dish matches the active Veg / Non-Veg selection.
 */
export function matchesDietaryFilter(
  dish: { dietaryTags: readonly string[] },
  filter: DietaryFilter
): boolean {
  if (filter === "veg") return isDishVeg(dish);
  if (filter === "non_veg") return !isDishVeg(dish);
  return true;
}
