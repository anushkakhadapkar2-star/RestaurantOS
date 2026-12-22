import { NextResponse } from "next/server";
import { getAllowedOrigins } from "./surface";

const ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const ALLOWED_HEADERS = "Content-Type, Authorization, Idempotency-Key, X-Tracking-Token";

export function resolveCorsOrigin(requestOrigin: string | null): string | null {
  if (!requestOrigin) return null;
  const normalized = requestOrigin.replace(/\/+$/, "");
  const allowed = getAllowedOrigins();
  return allowed.includes(normalized) ? normalized : null;
}

export function applyCorsHeaders(
  headers: Headers,
  requestOrigin: string | null
): void {
  const matched = resolveCorsOrigin(requestOrigin);
  if (matched) {
    headers.set("Access-Control-Allow-Origin", matched);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
    headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    headers.set("Vary", "Origin");
  }
}

export function handleCorsPreflight(req: Request): NextResponse {
  const origin = req.headers.get("origin");
  const matched = resolveCorsOrigin(origin);
  if (origin && !matched) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }
  const res = new NextResponse(null, { status: 204 });
  applyCorsHeaders(res.headers, origin);
  return res;
}
