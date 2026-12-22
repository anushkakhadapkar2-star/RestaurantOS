import { sql } from "drizzle-orm";
import { getAppDb } from "@/db";
import { getEnv } from "@/server/env";
import { NotFoundError } from "@/server/errors";

export interface TenantContext {
  restaurantId: string;
  slug: string;
  timezone: string;
  currency: string;
  countryCode: string;
}

interface TenantRow {
  id: string;
  slug: string;
  timezone: string;
  currency: string;
  country_code: string;
}

const TENANT_CACHE_TTL_MS = 30_000;
const tenantCache = new Map<string, { value: TenantContext; expiresAt: number }>();

function mapRow(row: TenantRow): TenantContext {
  return {
    restaurantId: row.id,
    slug: row.slug,
    timezone: row.timezone,
    currency: row.currency,
    countryCode: row.country_code,
  };
}

export function invalidateTenantCache(): void {
  tenantCache.clear();
}

export async function resolveActiveTenantById(
  restaurantId: string
): Promise<TenantContext | null> {
  const db = getAppDb();
  const res = await db.execute(
    sql`SELECT id, slug, timezone, currency, country_code FROM internal_directory.resolve_active_tenant_by_id(${restaurantId}::pg_catalog.uuid)`
  );
  const row = res.rows[0] as TenantRow | undefined;
  return row ? mapRow(row) : null;
}

export async function resolveActiveTenantBySlug(
  slug: string
): Promise<TenantContext | null> {
  const cacheKey = `slug:${slug}`;
  const cached = tenantCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const db = getAppDb();
  const res = await db.execute(
    sql`SELECT id, slug, timezone, currency, country_code FROM internal_directory.resolve_active_tenant_by_slug(${slug})`
  );
  const row = res.rows[0] as TenantRow | undefined;
  if (!row) return null;

  const ctx = mapRow(row);
  tenantCache.set(cacheKey, { value: ctx, expiresAt: Date.now() + TENANT_CACHE_TTL_MS });
  return ctx;
}

export async function resolveActiveTenantByDomain(
  host: string
): Promise<TenantContext | null> {
  const cleanHost = host.split(":")[0]?.toLowerCase() ?? "";
  if (!cleanHost) return null;

  const cacheKey = `host:${cleanHost}`;
  const cached = tenantCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const db = getAppDb();
  const res = await db.execute(
    sql`SELECT id, slug, timezone, currency, country_code FROM internal_directory.resolve_active_tenant_by_domain(${cleanHost})`
  );
  const row = res.rows[0] as TenantRow | undefined;
  if (row) {
    const ctx = mapRow(row);
    tenantCache.set(cacheKey, { value: ctx, expiresAt: Date.now() + TENANT_CACHE_TTL_MS });
    return ctx;
  }

  // Fallback to subdomain extraction when APP_BASE_DOMAIN is configured
  const env = getEnv();
  if (env.APP_BASE_DOMAIN && cleanHost.endsWith(`.${env.APP_BASE_DOMAIN.toLowerCase()}`)) {
    const sub = cleanHost.slice(0, -(env.APP_BASE_DOMAIN.length + 1));
    if (sub && !sub.includes(".")) {
      return resolveActiveTenantBySlug(sub);
    }
  }
  return null;
}

export async function resolveTenantContext(options?: {
  host?: string | null;
  slugOverride?: string | null;
}): Promise<TenantContext> {
  const env = getEnv();

  if (env.TENANT_MODE === "single") {
    const ctx = await resolveActiveTenantBySlug(env.DEFAULT_RESTAURANT_SLUG);
    if (!ctx) {
      throw new NotFoundError(
        `Default restaurant '${env.DEFAULT_RESTAURANT_SLUG}' is missing or inactive`
      );
    }
    return ctx;
  }

  if (options?.slugOverride) {
    const ctx = await resolveActiveTenantBySlug(options.slugOverride);
    if (ctx) return ctx;
  }

  if (options?.host) {
    const ctx = await resolveActiveTenantByDomain(options.host);
    if (ctx) return ctx;
  }

  throw new NotFoundError("Restaurant tenant could not be resolved");
}
