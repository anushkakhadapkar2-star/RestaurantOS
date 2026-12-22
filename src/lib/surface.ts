export type AppSurface = "customer" | "admin" | "api";

export function getAppSurface(): AppSurface {
  if (process.env.APP_SURFACE === "admin") return "admin";
  if (process.env.APP_SURFACE === "api") return "api";
  return "customer";
}

export function getCustomerAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_CUSTOMER_APP_URL ||
    process.env.CUSTOMER_APP_URL ||
    "http://localhost:3000"
  ).replace(/\/+$/, "");
}

export function getAdminAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_ADMIN_APP_URL ||
    process.env.ADMIN_APP_URL ||
    "http://localhost:3001"
  ).replace(/\/+$/, "");
}

export function getApiAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_URL ||
    "http://localhost:4000"
  ).replace(/\/+$/, "");
}

export function getAllowedOrigins(): string[] {
  const base = [getCustomerAppUrl(), getAdminAppUrl(), getApiAppUrl()];
  const extra = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return Array.from(new Set([...base, ...extra]));
}
