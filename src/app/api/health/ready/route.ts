import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getAppDb } from "@/db";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";
import { logger } from "@/server/logger";

export async function GET() {
  try {
    const db = getAppDb();
    await db.execute(sql`SELECT 1`);
    const tenant = await resolveTenantContext();

    return NextResponse.json({
      status: "ready",
      postgres: "ok",
      tenantMode: process.env.TENANT_MODE ?? "single",
      defaultTenantSlug: tenant.slug,
      currency: tenant.currency,
      timezone: tenant.timezone,
    });
  } catch (err) {
    logger.error({ err }, "Readiness check failed");
    return NextResponse.json(
      { status: "not_ready", postgres: "error" },
      { status: 503 }
    );
  }
}
