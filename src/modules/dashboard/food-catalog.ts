const SLUG_IMAGE_MAP: Record<string, string> = {
  "hero-feast": "/images/hero-feast.jpg",
  "butter-chicken": "/images/butter-chicken.jpg",
  "paneer-tikka": "/images/paneer-tikka.jpg",
  "dal-makhani": "/images/butter-chicken.jpg",
  "hyderabadi-dum-biryani": "/images/dum-biryani.jpg",
  "dum-biryani": "/images/dum-biryani.jpg",
  "garlic-naan": "/images/garlic-naan.jpg",
  "butter-garlic-naan": "/images/garlic-naan.jpg",
  "mango-lassi": "/images/mango-lassi.jpg",
  "alphonso-mango-lassi": "/images/mango-lassi.jpg",
  "gulab-jamun": "/images/gulab-jamun.jpg",
  "warm-gulab-jamun": "/images/gulab-jamun.jpg",
};

export function resolveDishImage(
  imageKey: string | null | undefined,
  slug: string,
  name?: string
): string {
  if (imageKey && imageKey.trim().length > 0) {
    return imageKey;
  }
  return getDishImage(slug, name);
}

export function getDishImage(slug: string, name?: string): string {
  const bySlug = SLUG_IMAGE_MAP[slug.toLowerCase()];
  if (bySlug) return bySlug;

  const lowerName = (name ?? "").toLowerCase();
  if (lowerName.includes("butter chicken") || lowerName.includes("dal")) {
    return "/images/butter-chicken.jpg";
  }
  if (lowerName.includes("paneer")) return "/images/paneer-tikka.jpg";
  if (lowerName.includes("biryani") || lowerName.includes("rice")) return "/images/dum-biryani.jpg";
  if (lowerName.includes("naan") || lowerName.includes("roti") || lowerName.includes("bread")) {
    return "/images/garlic-naan.jpg";
  }
  if (lowerName.includes("lassi") || lowerName.includes("drink")) return "/images/mango-lassi.jpg";
  if (lowerName.includes("jamun") || lowerName.includes("dessert") || lowerName.includes("sweet")) {
    return "/images/gulab-jamun.jpg";
  }

  return "/images/hero-feast.jpg";
}
