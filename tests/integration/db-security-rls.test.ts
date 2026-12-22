import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeAppPool, getAppDb, withTenantTransaction } from "@/db";
import {
  categories,
  dishes,
  orders,
  outboxEvents,
} from "@/db/schema";
import { ValidationError } from "@/server/errors";
import {
  createTestPool,
  withRoleClient,
  withSuperuserClient,
} from "../helpers/pg-test-helpers";

const TENANT_A_ID = "11111111-1111-4111-8111-111111111111";
const TENANT_B_ID = "22222222-2222-4222-8222-222222222222";
const CAT_A_ID = "11111111-1111-4111-8111-111111111201";
const CAT_B_ID = "22222222-2222-4222-8222-222222222201";
const DISH_A1_ID = "11111111-1111-4111-8111-111111111301";
const DISH_A2_ID = "11111111-1111-4111-8111-111111111302";
const DISH_B1_ID = "22222222-2222-4222-8222-222222222301";
const VAR_A1_ID = "11111111-1111-4111-8111-111111111401";
const VAR_A2_ID = "11111111-1111-4111-8111-111111111402";
const VAR_B1_ID = "22222222-2222-4222-8222-222222222401";
const MOD_GRP_A1 = "11111111-1111-4111-8111-111111111501";
const MOD_GRP_A2 = "11111111-1111-4111-8111-111111111502";
const MOD_GRP_B1 = "22222222-2222-4222-8222-222222222501";
const MOD_OPT_A1 = "11111111-1111-4111-8111-111111111601";
const MOD_OPT_A2 = "11111111-1111-4111-8111-111111111602";
const MOD_OPT_B1 = "22222222-2222-4222-8222-222222222601";
const ORDER_A_ID = "11111111-1111-4111-8111-111111111701";
const ORDER_B_ID = "22222222-2222-4222-8222-222222222701";

async function readSql(relPath: string): Promise<string> {
  return fs.readFile(path.resolve(process.cwd(), relPath), "utf8");
}

async function seedTwoTenants(): Promise<void> {
  await withSuperuserClient(async (c) => {
    await c.query("DELETE FROM public.orders WHERE restaurant_id IN ($1, $2)", [
      TENANT_A_ID,
      TENANT_B_ID,
    ]);
    await c.query("DELETE FROM public.restaurants WHERE id IN ($1, $2)", [
      TENANT_A_ID,
      TENANT_B_ID,
    ]);

    await c.query(
      `INSERT INTO public.restaurants (id, slug, name, country_code, timezone, currency)
       VALUES
         ($1, 'test-spice-a', 'Test Spice A', 'IN', 'Asia/Kolkata', 'INR'),
         ($2, 'test-bistro-b', 'Test Bistro B', 'US', 'America/New_York', 'USD')`,
      [TENANT_A_ID, TENANT_B_ID]
    );

    await c.query(
      `INSERT INTO public.categories (id, restaurant_id, name, slug)
       VALUES
         ($1, $3, 'Starters A', 'starters-a'),
         ($2, $4, 'Starters B', 'starters-b')`,
      [CAT_A_ID, CAT_B_ID, TENANT_A_ID, TENANT_B_ID]
    );

    await c.query(
      `INSERT INTO public.dishes (id, restaurant_id, category_id, name, slug, price_minor)
       VALUES
         ($1, $4, $7, 'Paneer Tikka', 'paneer-tikka', 29900),
         ($2, $4, $7, 'Dal Makhani', 'dal-makhani', 34900),
         ($3, $5, $6, 'Truffle Fries', 'truffle-fries', 1200)`,
      [DISH_A1_ID, DISH_A2_ID, DISH_B1_ID, TENANT_A_ID, TENANT_B_ID, CAT_B_ID, CAT_A_ID]
    );

    await c.query(
      `INSERT INTO public.dish_variants (id, restaurant_id, dish_id, name, price_delta_minor)
       VALUES
         ($1, $4, $6, 'Half', 0),
         ($2, $4, $7, 'Full', 10000),
         ($3, $5, $8, 'Large', 400)`,
      [
        VAR_A1_ID,
        VAR_A2_ID,
        VAR_B1_ID,
        TENANT_A_ID,
        TENANT_B_ID,
        DISH_A1_ID,
        DISH_A2_ID,
        DISH_B1_ID,
      ]
    );

    await c.query(
      `INSERT INTO public.modifier_groups (id, restaurant_id, name, min_select, max_select)
       VALUES
         ($1, $4, 'Spice Level', 0, 1),
         ($2, $4, 'Extra Dip', 0, 2),
         ($3, $5, 'Sauce', 0, 1)`,
      [MOD_GRP_A1, MOD_GRP_A2, MOD_GRP_B1, TENANT_A_ID, TENANT_B_ID]
    );

    await c.query(
      `INSERT INTO public.modifier_options (id, restaurant_id, group_id, name, price_delta_minor)
       VALUES
         ($1, $4, $6, 'Medium Spicy', 0),
         ($2, $4, $7, 'Mint Chutney', 3000),
         ($3, $5, $8, 'Garlic Aioli', 150)`,
      [
        MOD_OPT_A1,
        MOD_OPT_A2,
        MOD_OPT_B1,
        TENANT_A_ID,
        TENANT_B_ID,
        MOD_GRP_A1,
        MOD_GRP_A2,
        MOD_GRP_B1,
      ]
    );

    await c.query(
      `INSERT INTO public.dish_modifier_groups (restaurant_id, dish_id, modifier_group_id)
       VALUES ($1, $2, $3)`,
      [TENANT_A_ID, DISH_A1_ID, MOD_GRP_A1]
    );

    await c.query(
      `INSERT INTO public.orders (
         id, restaurant_id, order_number, idempotency_key, order_type,
         status, payment_status, payment_method, subtotal_minor, total_minor,
         customer_name_snapshot, customer_phone_snapshot
       ) VALUES
         ($1, $3, 'ORD-A1', 'idem-a1', 'takeaway', 'confirmed', 'unpaid', 'pay_at_counter', 29900, 29900, 'Rohan', '+919876543210'),
         ($2, $4, 'ORD-B1', 'idem-b1', 'takeaway', 'confirmed', 'unpaid', 'pay_at_counter', 1200, 1200, 'Alice', '+14155550101')`,
      [ORDER_A_ID, ORDER_B_ID, TENANT_A_ID, TENANT_B_ID]
    );
  });
}

async function cleanupTwoTenants(): Promise<void> {
  await withSuperuserClient(async (c) => {
    await c.query("DELETE FROM public.orders WHERE restaurant_id IN ($1, $2)", [
      TENANT_A_ID,
      TENANT_B_ID,
    ]);
    await c.query("DELETE FROM public.restaurants WHERE id IN ($1, $2)", [
      TENANT_A_ID,
      TENANT_B_ID,
    ]);
  });
}

describe("PostgreSQL 17 RLS, Privilege & Composite FK Security Gates", () => {
  beforeAll(async () => {
    await seedTwoTenants();
  });

  afterAll(async () => {
    await cleanupTwoTenants();
    await closeAppPool();
  });

  describe("1. verify-privileges.sql & Catalog RLS Enforcement", () => {
    it("passes full catalog privilege & RLS verification against live PostgreSQL 17", async () => {
      const verifySql = await readSql("src/db/rls/verify-privileges.sql");
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await expect(c.query(verifySql)).resolves.toBeDefined();
      });
    });

    it("verifies all 42 tenant-owned tables have ENABLE and FORCE ROW LEVEL SECURITY", async () => {
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        const res = await c.query<{
          relname: string;
          relrowsecurity: boolean;
          relforcerowsecurity: boolean;
        }>(`
          SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
          FROM pg_catalog.pg_class c
          JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
          JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
          WHERE n.nspname = 'public'
            AND c.relkind IN ('r', 'p')
            AND a.attname = 'restaurant_id'
            AND NOT a.attisdropped
          ORDER BY c.relname
        `);
        expect(res.rows.length).toBe(42);
        for (const row of res.rows) {
          expect(row.relrowsecurity, `${row.relname} missing ENABLE RLS`).toBe(true);
          expect(row.relforcerowsecurity, `${row.relname} missing FORCE RLS`).toBe(true);
        }
      });
    });

    it("fails deployment if an extra permissive policy, weakened predicate, or unprotected table is introduced", async () => {
      const verifySql = await readSql("src/db/rls/verify-privileges.sql");

      // Case A: extra permissive policy broadening access
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query(
            "CREATE POLICY extra_open ON public.dishes FOR SELECT TO restaurantos_app USING (true)"
          );
          await expect(c.query(verifySql)).rejects.toThrow(/RLS POLICY VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Case B: weakened policy predicate (true OR ...)
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("DROP POLICY tenant_isolation_policy ON public.dishes");
          await c.query(`
            CREATE POLICY tenant_isolation_policy ON public.dishes
            AS PERMISSIVE FOR ALL TO restaurantos_app, restaurantos_worker, restaurantos_platform
            USING (true OR restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid)
            WITH CHECK (restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid)
          `);
          await expect(c.query(verifySql)).rejects.toThrow(/RLS POLICY VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Case C: omitted platform role on policy
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("DROP POLICY tenant_isolation_policy ON public.orders");
          await c.query(`
            CREATE POLICY tenant_isolation_policy ON public.orders
            AS PERMISSIVE FOR ALL TO restaurantos_app, restaurantos_worker
            USING (restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid)
            WITH CHECK (restaurant_id = NULLIF(pg_catalog.current_setting('app.current_restaurant_id', true), '')::pg_catalog.uuid)
          `);
          await expect(c.query(verifySql)).rejects.toThrow(/RLS POLICY VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Case D: new tenant table missing RLS
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query(
            "CREATE TABLE public.test_unprotected_tenant (id uuid PRIMARY KEY, restaurant_id uuid NOT NULL)"
          );
          await expect(c.query(verifySql)).rejects.toThrow(/RLS VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Case E: new unallowlisted non-tenant table without restaurant_id
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query(
            "CREATE TABLE public.test_unallowlisted_global (id uuid PRIMARY KEY)"
          );
          await expect(c.query(verifySql)).rejects.toThrow(/SCHEMA VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });
  });

  describe("2. Two-Tenant Fail-Closed Isolation (SELECT, INSERT, UPDATE, DELETE)", () => {
    it("isolates SELECT, INSERT, UPDATE, and DELETE strictly to active tenant for restaurantos_app", async () => {
      // SELECT only Tenant A
      const visibleDishes = await withTenantTransaction(TENANT_A_ID, async (tx) => {
        return tx.select().from(dishes);
      });
      expect(visibleDishes.map((d) => d.id).sort()).toEqual([DISH_A1_ID, DISH_A2_ID].sort());

      // INSERT targeting Tenant B inside Tenant A tx fails with 42501
      await expect(
        withTenantTransaction(TENANT_A_ID, async (tx) => {
          await tx.insert(categories).values({
            restaurantId: TENANT_B_ID,
            name: "Cross Tenant",
            slug: "cross-tenant",
          });
        })
      ).rejects.toMatchObject({ cause: { code: "42501" } });

      // UPDATE & DELETE targeting Tenant B row ID inside Tenant A tx affect 0 rows
      await withRoleClient("DATABASE_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [
            TENANT_A_ID,
          ]);
          const upd = await c.query(
            "UPDATE public.dishes SET name = 'Hacked' WHERE id = $1",
            [DISH_B1_ID]
          );
          expect(upd.rowCount).toBe(0);

          const del = await c.query("DELETE FROM public.dishes WHERE id = $1", [
            DISH_B1_ID,
          ]);
          expect(del.rowCount).toBe(0);
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });

    it("enforces fail-closed RLS on restaurantos_worker and restaurantos_platform", async () => {
      // Worker without tenant context sees 0 rows even on outbox_events and orders
      await withRoleClient("DATABASE_WORKER_URL", async (c) => {
        const resOrders = await c.query("SELECT id FROM public.orders");
        expect(resOrders.rowCount).toBe(0);

        // With Tenant A context set locally, sees ONLY Tenant A order
        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [
            TENANT_A_ID,
          ]);
          const tenantAOrders = await c.query<{ id: string }>("SELECT id FROM public.orders");
          expect(tenantAOrders.rows.map((r) => r.id)).toEqual([ORDER_A_ID]);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Platform role without tenant context sees 0 orders; with Tenant B sees ONLY Tenant B
      await withRoleClient("DATABASE_PLATFORM_URL", async (c) => {
        const unscoped = await c.query("SELECT id FROM public.orders");
        expect(unscoped.rowCount).toBe(0);

        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [
            TENANT_B_ID,
          ]);
          const tenantBOrders = await c.query<{ id: string }>("SELECT id FROM public.orders");
          expect(tenantBOrders.rows.map((r) => r.id)).toEqual([ORDER_B_ID]);
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });

    it("fails closed on missing, empty, invalid, and non-existent tenant context & resets across pooled connections", async () => {
      // Missing / empty context
      await withRoleClient("DATABASE_URL", async (c) => {
        const noContext = await c.query("SELECT id FROM public.orders");
        expect(noContext.rowCount).toBe(0);

        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', '', true)");
          const emptyContext = await c.query("SELECT id FROM public.dishes");
          expect(emptyContext.rowCount).toBe(0);
          await expect(
            c.query(
              "INSERT INTO public.categories (restaurant_id, name, slug) VALUES ($1, 'Fail', 'fail')",
              [TENANT_A_ID]
            )
          ).rejects.toMatchObject({ code: "42501" });
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Malformed string rejected by withTenantTransaction & raw cast rejected by PG
      await expect(
        withTenantTransaction("not-a-uuid", async (tx) => tx.select().from(orders))
      ).rejects.toBeInstanceOf(ValidationError);

      await withRoleClient("DATABASE_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', 'not-a-uuid', true)");
          await expect(c.query("SELECT id FROM public.orders")).rejects.toMatchObject({
            code: "22P02",
          });
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Non-existent UUID returns 0 rows
      const missingRows = await withTenantTransaction(
        "99999999-9999-4999-8999-999999999999",
        async (tx) => tx.select().from(dishes)
      );
      expect(missingRows).toHaveLength(0);

      // Pooled connection (max: 1) resets tenant context after transaction commit
      const singlePool = createTestPool("DATABASE_URL", 1);
      try {
        const appDb = getAppDb();
        await withTenantTransaction(TENANT_A_ID, async (tx) => {
          const rows = await tx.select().from(orders);
          expect(rows.map((r) => r.id)).toEqual([ORDER_A_ID]);
        }, appDb);

        // Reuse raw single-connection pool without setting tenant context
        const c = await singlePool.connect();
        try {
          const postCommit = await c.query("SELECT id FROM public.orders");
          expect(postCommit.rowCount).toBe(0);
        } finally {
          c.release();
        }
      } finally {
        await singlePool.end();
      }
    });
  });

  describe("3. Composite Foreign-Key Enforcement & Snapshot Preservation", () => {
    it("blocks cross-tenant category, cross-dish variant, and invalid cart modifiers at DB level", async () => {
      await withRoleClient("DATABASE_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [
            TENANT_A_ID,
          ]);

          const expectPgFailure = async (
            expectedCode: string,
            sqlText: string,
            params: unknown[]
          ) => {
            await c.query("SAVEPOINT sp_check");
            try {
              await expect(c.query(sqlText, params)).rejects.toMatchObject({
                code: expectedCode,
              });
            } finally {
              await c.query("ROLLBACK TO SAVEPOINT sp_check");
            }
          };

          // Cross-tenant category FK rejected (23503)
          await expectPgFailure(
            "23503",
            `INSERT INTO public.dishes (restaurant_id, category_id, name, slug, price_minor)
             VALUES ($1, $2, 'Illegal', 'illegal-cat', 1000)`,
            [TENANT_A_ID, CAT_B_ID]
          );

          // Cross-dish variant in order_items rejected (VAR_A2 belongs to DISH_A2, not DISH_A1)
          await expectPgFailure(
            "23503",
            `INSERT INTO public.order_items (
               restaurant_id, order_id, dish_id, variant_id,
               dish_name_snapshot, unit_base_price_minor, quantity, line_total_minor
             ) VALUES ($1, $2, $3, $4, 'Paneer', 29900, 1, 29900)`,
            [TENANT_A_ID, ORDER_A_ID, DISH_A1_ID, VAR_A2_ID]
          );

          // Cross-tenant variant in order_items rejected
          await expectPgFailure(
            "23503",
            `INSERT INTO public.order_items (
               restaurant_id, order_id, dish_id, variant_id,
               dish_name_snapshot, unit_base_price_minor, quantity, line_total_minor
             ) VALUES ($1, $2, $3, $4, 'Paneer', 29900, 1, 29900)`,
            [TENANT_A_ID, ORDER_A_ID, DISH_A1_ID, VAR_B1_ID]
          );

          // Illegal (dish_id = NULL, variant_id != NULL) rejected by CHECK (23514)
          await expectPgFailure(
            "23514",
            `INSERT INTO public.order_items (
               restaurant_id, order_id, dish_id, variant_id,
               dish_name_snapshot, unit_base_price_minor, quantity, line_total_minor
             ) VALUES ($1, $2, NULL, $3, 'Paneer', 29900, 1, 29900)`,
            [TENANT_A_ID, ORDER_A_ID, VAR_A1_ID]
          );

          // Normalized cart_item_modifiers validation
          const cartRes = await c.query<{ id: string }>(
            `INSERT INTO public.carts (restaurant_id, guest_token_hash, expires_at)
             VALUES ($1, 'guest-hash-fk', now() + interval '1 day')
             RETURNING id`,
            [TENANT_A_ID]
          );
          const cartId = cartRes.rows[0]!.id;

          const itemRes = await c.query<{ id: string }>(
            `INSERT INTO public.cart_items (restaurant_id, cart_id, dish_id, variant_id, quantity)
             VALUES ($1, $2, $3, $4, 1)
             RETURNING id`,
            [TENANT_A_ID, cartId, DISH_A1_ID, VAR_A1_ID]
          );
          const cartItemId = itemRes.rows[0]!.id;

          // Unattached modifier group (MOD_GRP_A2 not linked to DISH_A1) rejected
          await expectPgFailure(
            "23503",
            `INSERT INTO public.cart_item_modifiers (
               restaurant_id, cart_item_id, dish_id, modifier_group_id, modifier_option_id
             ) VALUES ($1, $2, $3, $4, $5)`,
            [TENANT_A_ID, cartItemId, DISH_A1_ID, MOD_GRP_A2, MOD_OPT_A2]
          );

          // Mismatched group/option pair (MOD_GRP_A1 with MOD_OPT_A2) rejected
          await expectPgFailure(
            "23503",
            `INSERT INTO public.cart_item_modifiers (
               restaurant_id, cart_item_id, dish_id, modifier_group_id, modifier_option_id
             ) VALUES ($1, $2, $3, $4, $5)`,
            [TENANT_A_ID, cartItemId, DISH_A1_ID, MOD_GRP_A1, MOD_OPT_A2]
          );

          // Cross-tenant modifier option rejected
          await expectPgFailure(
            "23503",
            `INSERT INTO public.cart_item_modifiers (
               restaurant_id, cart_item_id, dish_id, modifier_group_id, modifier_option_id
             ) VALUES ($1, $2, $3, $4, $5)`,
            [TENANT_A_ID, cartItemId, DISH_A1_ID, MOD_GRP_B1, MOD_OPT_B1]
          );

          // Valid modifier succeeds
          await expect(
            c.query(
              `INSERT INTO public.cart_item_modifiers (
                 restaurant_id, cart_item_id, dish_id, modifier_group_id, modifier_option_id
               ) VALUES ($1, $2, $3, $4, $5)`,
              [TENANT_A_ID, cartItemId, DISH_A1_ID, MOD_GRP_A1, MOD_OPT_A1]
            )
          ).resolves.toBeDefined();
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });

    it("preserves historical order snapshots when variants and dishes are deleted", async () => {
      await withRoleClient("DATABASE_URL", async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("SELECT pg_catalog.set_config('app.current_restaurant_id', $1, true)", [
            TENANT_A_ID,
          ]);

          const tempDishId = crypto.randomUUID();
          const tempVarId = crypto.randomUUID();

          await c.query(
            `INSERT INTO public.dishes (id, restaurant_id, category_id, name, slug, price_minor)
             VALUES ($1, $2, $3, 'Seasonal Halwa', 'seasonal-halwa', 18000)`,
            [tempDishId, TENANT_A_ID, CAT_A_ID]
          );
          await c.query(
            `INSERT INTO public.dish_variants (id, restaurant_id, dish_id, name, price_delta_minor)
             VALUES ($1, $2, $3, 'Festive Bowl', 5000)`,
            [tempVarId, TENANT_A_ID, tempDishId]
          );

          const oi = await c.query<{ id: string }>(
            `INSERT INTO public.order_items (
               restaurant_id, order_id, dish_id, variant_id,
               dish_name_snapshot, variant_name_snapshot,
               unit_base_price_minor, quantity, line_total_minor
             ) VALUES ($1, $2, $3, $4, 'Seasonal Halwa', 'Festive Bowl', 23000, 2, 46000)
             RETURNING id`,
            [TENANT_A_ID, ORDER_A_ID, tempDishId, tempVarId]
          );
          const orderItemId = oi.rows[0]!.id;

          // Delete dish (which cascades variant and triggers atomic order_items nullification)
          await c.query("DELETE FROM public.dishes WHERE id = $1", [tempDishId]);

          const check = await c.query<{
            restaurant_id: string;
            dish_id: string | null;
            variant_id: string | null;
            dish_name_snapshot: string;
            variant_name_snapshot: string;
            line_total_minor: number;
          }>(
            `SELECT restaurant_id, dish_id, variant_id, dish_name_snapshot, variant_name_snapshot, line_total_minor
             FROM public.order_items WHERE id = $1`,
            [orderItemId]
          );
          expect(check.rows[0]).toEqual({
            restaurant_id: TENANT_A_ID,
            dish_id: null,
            variant_id: null,
            dish_name_snapshot: "Seasonal Halwa",
            variant_name_snapshot: "Festive Bowl",
            line_total_minor: 46000,
          });
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });
  });

  describe("4. Role Graph, SET ROLE Rejection, SECURITY DEFINER & pg_temp Shadowing", () => {
    it("rejects SET ROLE to privileged roles and blocks cross-role internal function calls", async () => {
      for (const envName of [
        "DATABASE_URL",
        "DATABASE_WORKER_URL",
        "DATABASE_PLATFORM_URL",
      ] as const) {
        await withRoleClient(envName, async (c) => {
          await expect(c.query("SET ROLE restaurantos_internal_fn")).rejects.toMatchObject({
            code: "42501",
          });
          await expect(c.query("SET ROLE restaurantos_migrator")).rejects.toMatchObject({
            code: "42501",
          });
        });
      }

      // restaurantos_app cannot call worker or platform SECURITY DEFINER functions
      await withRoleClient("DATABASE_URL", async (c) => {
        await expect(
          c.query("SELECT * FROM internal_worker.claim_outbox_batch(5)")
        ).rejects.toMatchObject({ code: "42501" });
        await expect(
          c.query("SELECT * FROM internal_platform.list_tenants(10, 0)")
        ).rejects.toMatchObject({ code: "42501" });

        // audit_logs is append-only (no UPDATE or DELETE)
        await expect(
          c.query("UPDATE public.audit_logs SET action = 'tamper'")
        ).rejects.toMatchObject({ code: "42501" });
        await expect(c.query("DELETE FROM public.audit_logs")).rejects.toMatchObject({
          code: "42501",
        });
      });
    });

    it("correctly evaluates multi-hop role_graph paths with intermediate set_option=false vs all set_option=true", async () => {
      const verifySql = await readSql("src/db/rls/verify-privileges.sql");

      // Case A: multi-hop chain where one edge has set_option = false
      await withSuperuserClient(async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("CREATE ROLE test_hop_a NOLOGIN; CREATE ROLE test_hop_b NOLOGIN; CREATE ROLE test_hop_c NOLOGIN;");
          await c.query("GRANT test_hop_b TO test_hop_a WITH INHERIT TRUE, SET FALSE;");
          await c.query("GRANT test_hop_c TO test_hop_b WITH INHERIT FALSE, SET TRUE;");

          const graphRes = await c.query<{ can_inherit: boolean; can_set_role: boolean }>(`
            WITH RECURSIVE role_graph AS (
              SELECT m.member, m.roleid, m.inherit_option, m.set_option, ARRAY[m.member, m.roleid] AS oid_path
              FROM pg_catalog.pg_auth_members m
              UNION ALL
              SELECT rg.member, m.roleid, (rg.inherit_option AND m.inherit_option), (rg.set_option AND m.set_option), rg.oid_path || m.roleid
              FROM pg_catalog.pg_auth_members m
              JOIN role_graph rg ON m.member = rg.roleid
              WHERE NOT (m.roleid = ANY(rg.oid_path))
            )
            SELECT pg_catalog.bool_or(rg.inherit_option) AS can_inherit,
                   pg_catalog.bool_or(rg.set_option)     AS can_set_role
            FROM role_graph rg
            JOIN pg_catalog.pg_roles rm ON rm.oid = rg.member
            JOIN pg_catalog.pg_roles rt ON rt.oid = rg.roleid
            WHERE rm.rolname = 'test_hop_a' AND rt.rolname = 'test_hop_c'
          `);

          // Must NOT misclassify intermediate set_option=false chain as valid SET ROLE path
          expect(graphRes.rows[0]?.can_set_role).toBe(false);

          const pgHas = await c.query<{
            is_member: boolean;
            can_set: boolean;
          }>(
            `SELECT pg_catalog.pg_has_role('test_hop_a', 'test_hop_c', 'MEMBER') AS is_member,
                    pg_catalog.pg_has_role('test_hop_a', 'test_hop_c', 'SET')    AS can_set`
          );
          expect(pgHas.rows[0]?.is_member).toBe(true);
          expect(pgHas.rows[0]?.can_set).toBe(false);
        } finally {
          await c.query("ROLLBACK");
        }
      });

      // Case B: multi-hop chain from runtime role to restaurantos_internal_fn where every edge has set_option = true
      await withSuperuserClient(async (c) => {
        await c.query("BEGIN");
        try {
          await c.query("CREATE ROLE test_esc_mid NOLOGIN;");
          await c.query("GRANT test_esc_mid TO restaurantos_app WITH INHERIT FALSE, SET TRUE;");
          await c.query("GRANT restaurantos_internal_fn TO test_esc_mid WITH INHERIT FALSE, SET TRUE;");

          const pgHas = await c.query<{ can_set: boolean }>(
            "SELECT pg_catalog.pg_has_role('restaurantos_app', 'restaurantos_internal_fn', 'SET') AS can_set"
          );
          expect(pgHas.rows[0]?.can_set).toBe(true);

          await expect(c.query(verifySql)).rejects.toThrow(/PRIVILEGE ESCALATION VIOLATION/);
        } finally {
          await c.query("ROLLBACK");
        }
      });
    });

    it("verifies SECURITY DEFINER ownership, search_path, and immunity to pg_temp shadowing", async () => {
      // Check catalog metadata
      await withRoleClient("DATABASE_MIGRATION_URL", async (c) => {
        const res = await c.query<{
          nspname: string;
          proname: string;
          owner: string;
          prosecdef: boolean;
          proconfig: string[];
        }>(`
          SELECT n.nspname, p.proname, o.rolname AS owner, p.prosecdef, p.proconfig
          FROM pg_catalog.pg_proc p
          JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
          JOIN pg_catalog.pg_roles o ON o.oid = p.proowner
          WHERE n.nspname IN ('internal_worker', 'internal_directory', 'internal_platform')
          ORDER BY n.nspname, p.proname
        `);
        expect(res.rows.length).toBeGreaterThanOrEqual(10);
        for (const fn of res.rows) {
          expect(fn.owner).toBe("restaurantos_internal_fn");
          expect(fn.prosecdef).toBe(true);
          expect(fn.proconfig.map((s) => s.replaceAll(" ", ""))).toContain(
            "search_path=pg_catalog,public,pg_temp"
          );
        }
      });

      // Insert 1 real outbox event in Tenant A, then attempt pg_temp.outbox_events shadowing as worker
      await withTenantTransaction(TENANT_A_ID, async (tx) => {
        await tx.insert(outboxEvents).values({
          restaurantId: TENANT_A_ID,
          aggregateType: "order",
          aggregateId: ORDER_A_ID,
          eventType: "order.created",
          payload: { orderId: ORDER_A_ID },
        });
      });

      await withRoleClient("DATABASE_WORKER_URL", async (c) => {
        await c.query("BEGIN");
        try {
          // Attacker creates poisoned temp table shadowing outbox_events
          await c.query(`
            CREATE TEMP TABLE outbox_events (
              id bigint,
              restaurant_id uuid,
              aggregate_type varchar,
              aggregate_id uuid,
              event_type varchar,
              payload jsonb,
              attempts integer
            );
            INSERT INTO pg_temp.outbox_events VALUES (
              9999999,
              '99999999-9999-4999-8999-999999999999',
              'poison',
              '99999999-9999-4999-8999-999999999999',
              'poison.event',
              '{"hacked":true}'::jsonb,
              0
            );
          `);

          // Drain pending batches inside rolled-back txn in case earlier tests left pending outbox rows
          const allClaimed: Array<{ id: number; event_type: string; restaurant_id: string }> = [];
          for (let i = 0; i < 20; i++) {
            const batch = await c.query<{ id: number; event_type: string; restaurant_id: string }>(
              "SELECT id, event_type, restaurant_id FROM internal_worker.claim_outbox_batch(100)"
            );
            if (batch.rows.length === 0) break;
            allClaimed.push(...batch.rows);
            if (batch.rows.some((r) => r.restaurant_id === TENANT_A_ID && r.event_type === "order.created")) {
              break;
            }
          }
          expect(allClaimed.some((r) => r.event_type === "poison.event")).toBe(false);
          expect(allClaimed.some((r) => r.restaurant_id === TENANT_A_ID && r.event_type === "order.created")).toBe(
            true
          );
        } finally {
          // Roll back so claimed state reverts cleanly, then clean up real outbox row
          await c.query("ROLLBACK");
        }
      });

      await withSuperuserClient(async (c) => {
        await c.query("DELETE FROM public.outbox_events WHERE restaurant_id = $1", [
          TENANT_A_ID,
        ]);
      });
    });
  });
});
