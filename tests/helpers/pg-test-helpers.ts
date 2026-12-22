import "dotenv/config";
import { Pool, type PoolClient } from "pg";

export function getRequiredEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required env var for tests: ${name}`);
  }
  return val;
}

export function createTestPool(urlEnvName: string, max = 5): Pool {
  return new Pool({
    connectionString: getRequiredEnv(urlEnvName),
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
}

export async function withRoleClient<T>(
  urlEnvName: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = createTestPool(urlEnvName, 1);
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
    await pool.end();
  }
}

export async function withSuperuserClient<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const db = process.env.POSTGRES_DB ?? "restaurantos";
  const user = process.env.POSTGRES_USER ?? "postgres";
  const pw = process.env.POSTGRES_PASSWORD ?? "postgres_local_dev_pw";
  const host = process.env.POSTGRES_HOST ?? "127.0.0.1";
  const port = process.env.POSTGRES_PORT ?? "5432";
  const pool = new Pool({
    connectionString: `postgresql://${user}:${pw}@${host}:${port}/${db}`,
    max: 1,
  });
  const client = await pool.connect();
  try {
    return await fn(client);
  } finally {
    client.release();
    await pool.end();
  }
}
