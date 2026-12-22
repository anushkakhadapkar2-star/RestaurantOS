import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

async function verifyAll(): Promise<void> {
  const migrationUrl = process.env.DATABASE_MIGRATION_URL;
  const appUrl = process.env.DATABASE_URL;
  const workerUrl = process.env.DATABASE_WORKER_URL;

  if (!migrationUrl || !appUrl || !workerUrl) {
    throw new Error("DATABASE_MIGRATION_URL, DATABASE_URL, and DATABASE_WORKER_URL are required");
  }

  // 1. Run static catalog privilege + RLS verification as migrator
  const migratorPool = new Pool({ connectionString: migrationUrl, max: 1 });
  try {
    const verifySql = await fs.readFile(
      path.resolve(process.cwd(), "src/db/rls/verify-privileges.sql"),
      "utf8"
    );
    await migratorPool.query(verifySql);
    console.log("[db:verify] Catalog privilege & RLS verification passed.");
  } finally {
    await migratorPool.end();
  }

  // 2. Runtime execution verification as restaurantos_app
  const appPool = new Pool({ connectionString: appUrl, max: 1 });
  try {
    await appPool.query(
      "SELECT * FROM internal_directory.resolve_active_tenant_by_id('00000000-0000-0000-0000-000000000000'::pg_catalog.uuid)"
    );
    console.log("[db:verify] restaurantos_app internal_directory execution passed.");
  } finally {
    await appPool.end();
  }

  // 3. Runtime execution verification as restaurantos_worker
  const workerPool = new Pool({ connectionString: workerUrl, max: 1 });
  try {
    await workerPool.query("SELECT * FROM internal_worker.list_active_tenant_ids()");
    await workerPool.query("SELECT * FROM internal_worker.claim_outbox_batch(5)");
    console.log("[db:verify] restaurantos_worker internal_worker execution passed.");
  } finally {
    await workerPool.end();
  }
}

verifyAll().catch((err) => {
  console.error("[db:verify] FAILED:", err);
  process.exit(1);
});
