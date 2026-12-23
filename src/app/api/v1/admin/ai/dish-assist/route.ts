import { NextResponse } from "next/server";
import { z } from "zod";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import {
  GeminiApiError,
  GeminiNotConfiguredError,
  GeminiRateLimitError,
  generateGeminiText,
} from "@/server/ai";

const requestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  categoryName: z.string().trim().max(80).optional(),
  isVeg: z.boolean().optional(),
  spiceLevel: z.string().trim().max(40).optional(),
});

export async function POST(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  try {
    await requireStaffSession("menu:write", req.headers);
    const parsed = requestSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter a dish name (at least 2 characters) first." },
        { status: 400 }
      );
    }

    const { name, categoryName, isVeg, spiceLevel } = parsed.data;
    const dietaryLabel = isVeg === false ? "Non-Vegetarian" : "Vegetarian";

    const description = await generateGeminiText({
      systemInstruction:
        "You write appetizing, concise restaurant menu descriptions for Ashish Kitchen. Reply with only 1-2 short, natural sentences (max 32 words), no quotes, no markdown, no emojis.",
      prompt: `Dish: ${name}
Category: ${categoryName || "Specials"}
Dietary: ${dietaryLabel}
Spice level: ${spiceLevel || "Medium"}`,
      temperature: 0.7,
      maxOutputTokens: 120,
    });

    return NextResponse.json({ description });
  } catch (err) {
    if (err instanceof GeminiNotConfiguredError) {
      return NextResponse.json(
        { error: err.message, code: "AI_NOT_CONFIGURED" },
        { status: 503 }
      );
    }
    if (err instanceof GeminiRateLimitError) {
      return NextResponse.json(
        { error: err.message, code: "AI_RATE_LIMITED" },
        { status: 429 }
      );
    }
    if (err instanceof GeminiApiError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    return apiErrorResponse(err, { route: "POST /api/v1/admin/ai/dish-assist" });
  }
}
