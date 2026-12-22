import { NextResponse, type NextRequest } from "next/server";
import { applyCorsHeaders, handleCorsPreflight } from "@/lib/cors";
import { getAppSurface } from "@/lib/surface";

const ADMIN_PUBLIC_PREFIXES = [
  "/orders",
  "/dishes",
  "/stock",
  "/staff",
  "/delivery-partner",
  "/delivery",
  "/coupons",
  "/settings",
  "/tables",
  "/pos",
  "/attendance",
  "/payroll",
  "/customers",
  "/reports",
  "/audit",
  "/login",
];

const CUSTOMER_ONLY_PREFIXES = [
  "/menu",
  "/cart",
  "/checkout",
  "/register",
  "/account",
];

const DASHBOARD_REDIRECTS: Record<string, string> = {
  "/dashboard": "/",
  "/dashboard/orders": "/orders",
  "/dashboard/menu": "/dishes",
  "/dashboard/categories": "/dishes",
  "/dashboard/coupons": "/coupons",
  "/dashboard/staff": "/staff",
  "/dashboard/settings": "/settings",
  "/dashboard/tables": "/settings",
  "/dashboard/customers": "/orders",
  "/dashboard/analytics": "/",
};

export function proxy(request: NextRequest) {
  const surface = getAppSurface();
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (request.method === "OPTIONS") {
      return handleCorsPreflight(request);
    }
    if (
      surface === "customer" &&
      (pathname.startsWith("/api/v1/admin") ||
        pathname.startsWith("/api/v1/delivery-partner"))
    ) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const res = NextResponse.next();
    applyCorsHeaders(res.headers, request.headers.get("origin"));
    return res;
  }

  if (surface === "customer") {
    if (
      pathname === "/admin" ||
      pathname.startsWith("/admin/") ||
      pathname === "/dashboard" ||
      pathname.startsWith("/dashboard/")
    ) {
      return NextResponse.rewrite(new URL("/surface-404", request.url));
    }
    if (pathname === "/dishes") {
      return NextResponse.redirect(new URL("/menu", request.url));
    }
    return NextResponse.next();
  }

  // Admin surface (port 3001)
  if (pathname === "/admin") {
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (pathname in DASHBOARD_REDIRECTS) {
    return NextResponse.redirect(new URL(DASHBOARD_REDIRECTS[pathname]!, request.url));
  }
  if (pathname.startsWith("/dashboard/")) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (pathname === "/") {
    return NextResponse.rewrite(new URL("/admin", request.url));
  }

  if (pathname.startsWith("/dishes/")) {
    return NextResponse.rewrite(new URL("/surface-404", request.url));
  }

  if (
    ADMIN_PUBLIC_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return NextResponse.rewrite(new URL(`/admin${pathname}`, request.url));
  }

  if (
    CUSTOMER_ONLY_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )
  ) {
    return NextResponse.rewrite(new URL("/surface-404", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images/|uploads/).*)",
  ],
};
