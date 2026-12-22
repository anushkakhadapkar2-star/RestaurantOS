import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

async function runSqlFile(client: { query: (sql: string) => Promise<unknown> }, relPath: string) {
  const fullPath = path.resolve(process.cwd(), relPath);
  const content = await fs.readFile(fullPath, "utf8");
  await client.query(content);
}

export async function runMigrationsAndSecurity(): Promise<void> {
  const migrationUrl = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!migrationUrl) {
    throw new Error("DATABASE_MIGRATION_URL is required to run migrations");
  }

  const pool = new Pool({ connectionString: migrationUrl, max: 2 });
  try {
    const db = drizzle(pool);
    console.log("[db:migrate] Applying Drizzle schema migrations...");
    await migrate(db, {
      migrationsFolder: path.resolve(process.cwd(), "src/db/migrations"),
      migrationsSchema: "drizzle",
      migrationsTable: "__drizzle_migrations",
    });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      console.log("[db:migrate] Applying PG17 composite ON DELETE SET NULL constraints...");
      await runSqlFile(client, "src/db/rls/01-composite-set-null.sql");
      console.log("[db:migrate] Applying 34 tenant table RLS policies & runtime grants...");
      await runSqlFile(client, "src/db/rls/policies.sql");
      console.log("[db:migrate] Installing hardened SECURITY DEFINER functions...");
      await runSqlFile(client, "src/db/rls/worker-functions.sql");
      console.log("[db:migrate] Running deployment privilege & RLS verification...");
      await runSqlFile(client, "src/db/rls/verify-privileges.sql");
      await client.query("COMMIT");
      console.log("[db:migrate] All migrations, RLS policies, and privilege checks succeeded.");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runMigrationsAndSecurity().catch((err) => {
    console.error("[db:migrate] FAILED:", err);
    process.exit(1);
  });
}
