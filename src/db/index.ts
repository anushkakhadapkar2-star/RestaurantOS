import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import { z } from "zod";
import { ValidationError } from "@/server/errors";
import * as schema from "./schema";

export type AppDatabase = NodePgDatabase<typeof schema>;
export type TenantTransaction = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

const uuidSchema = z.string().uuid("Invalid tenant restaurantId UUID");

const globalPools = globalThis as unknown as {
  __restaurantosAppPool?: Pool;
  __restaurantosAppDb?: AppDatabase;
};

export function createPgPool(connectionString: string, max = 20): Pool {
  const config: PoolConfig = {
    connectionString,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };
  return new Pool(config);
}

export function getAppPool(): Pool {
  if (!globalPools.__restaurantosAppPool) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL environment variable is required");
    }
    const max = Number(process.env.PG_POOL_MAX ?? 20);
    globalPools.__restaurantosAppPool = createPgPool(url, Number.isFinite(max) ? max : 20);
  }
  return globalPools.__restaurantosAppPool;
}

export function getAppDb(): AppDatabase {
  if (!globalPools.__restaurantosAppDb) {
    globalPools.__restaurantosAppDb = drizzle(getAppPool(), { schema });
  }
  return globalPools.__restaurantosAppDb;
}

/**
 * Runs a callback inside a PostgreSQL transaction scoped strictly to a single
 * tenant via transaction-local `app.current_restaurant_id` (`is_local = true`).
 * Pooled connections automatically reset this GUC upon COMMIT or ROLLBACK.
 */
export async function withTenantTransaction<T>(
  restaurantId: string,
  fn: (tx: TenantTransaction) => Promise<T>,
  db: AppDatabase = getAppDb()
): Promise<T> {
  const parsed = uuidSchema.safeParse(restaurantId);
  if (!parsed.success) {
    throw new ValidationError("Invalid tenant restaurantId", parsed.error.flatten());
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_catalog.set_config('app.current_restaurant_id', ${parsed.data}, true)`
    );
    return fn(tx);
  });
}

export async function closeAppPool(): Promise<void> {
  if (globalPools.__restaurantosAppPool) {
    await globalPools.__restaurantosAppPool.end();
    globalPools.__restaurantosAppPool = undefined;
    globalPools.__restaurantosAppDb = undefined;
  }
}
