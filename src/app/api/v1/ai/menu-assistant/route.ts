import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isDishVeg } from "@/lib/dietary";
import { getAppSurface } from "@/lib/surface";
import { getAuthContext } from "@/modules/auth/session";
import { getPublicStorefrontData, type PublicDishDTO } from "@/modules/catalog/service";
import { getOrderTrackingDetail } from "@/modules/orders/service";
import { formatMoney } from "@/modules/tenancy/currency";
import {
  GeminiRateLimitError,
  generateGeminiText,
  isGeminiConfigured,
} from "@/server/ai";

const requestSchema = z.object({
  question: z.string().trim().min(2).max(300),
  currentOrderNumber: z.string().trim().max(40).optional(),
});

function formatOrderStatusLabel(status: string): string {
  return status
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function matchDishesLocally(
  question: string,
  dishes: PublicDishDTO[]
): PublicDishDTO[] {
  const q = question.toLowerCase();
  const wantsVeg = /\bveg\b|vegetarian|paneer|dal|mushroom/.test(q) && !/\bnon[\s-]?veg\b/.test(q);
  const wantsNonVeg = /\bnon[\s-]?veg\b|chicken|mutton|lamb|fish|prawn|egg/.test(q);
  const wantsSweet = /sweet|dessert|gulab|lassi|drink|beverage/.test(q);
  const wantsSpicy = /spicy|hot|tikka|biryani|masala/.test(q);

  const priceMatch = q.match(/(?:under|below|less than|<=?)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})/i);
  const maxMinor = priceMatch ? Number(priceMatch[1]) * 100 : null;

  const scored = dishes
    .filter((d) => d.isAvailable)
    .map((d) => {
      let score = d.isFeatured ? 2 : 0;
      const veg = isDishVeg(d);
      if (wantsVeg && !veg) return { d, score: -10 };
      if (wantsNonVeg && veg) return { d, score: -10 };
      if (maxMinor !== null && d.effectivePriceMinor > maxMinor) return { d, score: -10 };

      const hay = `${d.name} ${d.categoryName} ${d.description ?? ""}`.toLowerCase();
      if (wantsSweet && /dessert|drink|gulab|lassi|kheer/.test(hay)) score += 5;
      if (wantsSpicy && ((d.spiceLevel ?? 0) >= 3 || /tikka|biryani|curry/.test(hay))) {
        score += 3;
      }

      for (const word of q.split(/\s+/)) {
        if (word.length >= 3 && hay.includes(word)) score += 4;
      }
      return { d, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, 3).map((x) => x.d);
}

export async function POST(req: Request) {
  if (getAppSurface() === "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = requestSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please type a short question." },
      { status: 400 }
    );
  }

  const { question, currentOrderNumber } = parsed.data;
  const q = question.toLowerCase();
  const storefront = await getPublicStorefrontData(req.headers.get("host"), false);

  // 1. Order status lookup (detects SG-1074 style order numbers or order status questions)
  const orderNumMatch = question.match(/\b([A-Za-z]{2,6}-\d{3,6})\b/);
  const asksOrderStatus =
    Boolean(orderNumMatch) ||
    /\b(status|track|where is my order|my order|order number|eta|ready|preparing|delivered)\b/i.test(
      q
    );

  if (asksOrderStatus) {
    const cleanNum = (orderNumMatch?.[1] || currentOrderNumber || "")
      .trim()
      .toUpperCase();

    if (!cleanNum) {
      return NextResponse.json({
        reply:
          "Please include your order number (for example: \"Status of SG-1074\") or open the Track Order page to check live progress.",
        source: "orders",
        recommendedDishes: [],
        actionLink: { label: "Go to Track Order", href: "/orders" },
      });
    }

    try {
      const ctx = await getAuthContext(req.headers);
      const cookieStore = await cookies();
      const trackingToken = cookieStore.get(`ros_track_${cleanNum}`)?.value || null;
      const order = await getOrderTrackingDetail(
        ctx.tenant.restaurantId,
        cleanNum,
        { userId: ctx.user?.id ?? null, isStaff: Boolean(ctx.staffMember?.isActive) },
        { trackingToken }
      );

      const statusLabel = formatOrderStatusLabel(order.status);
      const typeLabel = formatOrderStatusLabel(order.orderType);
      const totalFormatted = formatMoney(
        order.totalMinor,
        storefront.restaurant.currency,
        storefront.restaurant.countryCode
      );
      const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);

      return NextResponse.json({
        reply: `Order ${order.orderNumber} (${typeLabel}, ${itemCount} item${
          itemCount === 1 ? "" : "s"
        }, ${totalFormatted}) is currently ${statusLabel}.`,
        source: "orders",
        recommendedDishes: [],
        actionLink: {
          label: `Track ${order.orderNumber}`,
          href: `/orders/${encodeURIComponent(order.orderNumber)}`,
        },
      });
    } catch {
      return NextResponse.json({
        reply: `I couldn't access details for order ${cleanNum} from this session. Please open Track Order and enter ${cleanNum} with your phone number.`,
        source: "orders",
        recommendedDishes: [],
        actionLink: { label: `Open Track Order`, href: `/orders` },
      });
    }
  }

  // 2. Restaurant info / FAQ answers (hours, location, phone, delivery, payment)
  if (/\b(open|close|hours|timing|timings|available now)\b/i.test(q)) {
    const state = storefront.restaurant.isOpenNow
      ? "open and accepting orders right now"
      : "currently paused for new orders";
    return NextResponse.json({
      reply: `${storefront.restaurant.name} is ${state}. Typical prep time is about 25 minutes (${storefront.restaurant.timezone}).`,
      source: "faq",
      recommendedDishes: [],
    });
  }

  if (/\b(address|location|where are you|visit|direction)\b/i.test(q)) {
    const addr = [
      storefront.restaurant.addressLine1,
      storefront.restaurant.city,
      storefront.restaurant.state,
      storefront.restaurant.postalCode,
    ]
      .filter(Boolean)
      .join(", ");
    return NextResponse.json({
      reply: `You can find ${storefront.restaurant.name} at ${addr || "our listed branch address"}.${
        storefront.restaurant.phone ? ` Call us at ${storefront.restaurant.phone}.` : ""
      }`,
      source: "faq",
      recommendedDishes: [],
    });
  }

  if (/\b(phone|call|contact|number|help|support)\b/i.test(q)) {
    return NextResponse.json({
      reply: storefront.restaurant.phone
        ? `You can reach ${storefront.restaurant.name} directly at ${storefront.restaurant.phone}.`
        : `Please visit our account or order tracking page for support from ${storefront.restaurant.name}.`,
      source: "faq",
      recommendedDishes: [],
    });
  }

  if (/\b(payment|pay|upi|card|cash|razorpay|online)\b/i.test(q)) {
    return NextResponse.json({
      reply:
        "You can pay online (UPI / Credit & Debit Cards via Razorpay when enabled) or choose Cash / Pay at Counter at checkout.",
      source: "faq",
      recommendedDishes: [],
      actionLink: { label: "View Cart & Checkout", href: "/cart" },
    });
  }

  if (/\b(delivery|minimum order|min order|free delivery|takeaway|dine)\b/i.test(q)) {
    const minDel = formatMoney(
      storefront.settings.minDeliveryOrderMinor,
      storefront.restaurant.currency,
      storefront.restaurant.countryCode
    );
    return NextResponse.json({
      reply: `We support Dine-in, Takeaway, and Delivery. Minimum delivery order is ${minDel}.`,
      source: "faq",
      recommendedDishes: [],
      actionLink: { label: "Explore Menu", href: "/menu" },
    });
  }

  // 3. Menu recommendations (Gemini when configured, smart local catalog matcher otherwise)
  const availableDishes = storefront.dishes.filter((d) => d.isAvailable);
  const recommended = matchDishesLocally(question, availableDishes).map((d) => ({
    id: d.id,
    slug: d.slug,
    name: d.name,
    isVeg: isDishVeg(d),
    priceFormatted: formatMoney(
      d.effectivePriceMinor,
      storefront.restaurant.currency,
      storefront.restaurant.countryCode
    ),
  }));

  if (!isGeminiConfigured()) {
    const reply =
      recommended.length > 0
        ? `Here are the top matches from ${storefront.restaurant.name}: ${recommended
            .map((d) => `${d.name} (${d.priceFormatted})`)
            .join(", ")}.`
        : `I couldn't find an exact match on the current menu, but you can browse all ${availableDishes.length} available dishes on our Menu page.`;

    return NextResponse.json({
      reply,
      source: "catalog",
      recommendedDishes: recommended,
    });
  }

  try {
    const menuSummary = availableDishes
      .slice(0, 40)
      .map((d) => {
        const price = formatMoney(
          d.effectivePriceMinor,
          storefront.restaurant.currency,
          storefront.restaurant.countryCode
        );
        const diet = isDishVeg(d) ? "Veg" : "Non-Veg";
        return `- ${d.name} | ${d.categoryName} | ${diet} | ${price} | Spice: ${d.spiceLevel ?? "Medium"}${
          d.description ? ` | ${d.description}` : ""
        }`;
      })
      .join("\n");

    const reply = await generateGeminiText({
      systemInstruction: `You are the friendly assistant for ${storefront.restaurant.name}. Answer the user's question accurately using only the provided live menu. Keep answers concise (2-3 short sentences) and never invent dishes or order statuses.`,
      prompt: `Live Menu:\n${menuSummary}\n\nCustomer Question: ${question}`,
      temperature: 0.5,
      maxOutputTokens: 200,
    });

    return NextResponse.json({
      reply,
      source: "gemini",
      recommendedDishes: recommended,
    });
  } catch (err) {
    if (err instanceof GeminiRateLimitError) {
      return NextResponse.json(
        {
          reply:
            recommended.length > 0
              ? `Top menu matches right now: ${recommended
                  .map((d) => `${d.name} (${d.priceFormatted})`)
                  .join(", ")}.`
              : "Our AI helper is briefly busy. Please browse our Menu page or try again in a moment.",
          source: "catalog",
          recommendedDishes: recommended,
        },
        { status: 200 }
      );
    }

    return NextResponse.json({
      reply:
        recommended.length > 0
          ? `Here are the best matches from our menu: ${recommended
              .map((d) => `${d.name} (${d.priceFormatted})`)
              .join(", ")}.`
          : "Browse our Menu page to explore all available dishes.",
      source: "catalog",
      recommendedDishes: recommended,
    });
  }
}
