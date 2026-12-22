import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { closeAppPool, getAppDb, withTenantTransaction } from "@/db";
import { restaurantMembers, user } from "@/db/schema";
import { auth } from "@/server/auth";
import { withSuperuserClient } from "../helpers/pg-test-helpers";

const AUTH_TEST_RESTAURANT_ID = "33333333-3333-4333-8333-333333333333";

describe("Better Auth PostgreSQL 17 & UUID Integration", () => {
  const createdEmails: string[] = [];

  beforeAll(async () => {
    await withSuperuserClient(async (c) => {
      await c.query(
        `INSERT INTO public.restaurants (id, slug, name, country_code, timezone, currency)
         VALUES ($1, 'auth-test-rest', 'Auth Test Rest', 'IN', 'Asia/Kolkata', 'INR')
         ON CONFLICT (slug) DO NOTHING`,
        [AUTH_TEST_RESTAURANT_ID]
      );
    });
  });

  afterAll(async () => {
    await withSuperuserClient(async (c) => {
      for (const email of createdEmails) {
        await c.query('DELETE FROM public."user" WHERE email = $1', [email]);
      }
      await c.query("DELETE FROM public.restaurants WHERE id = $1", [
        AUTH_TEST_RESTAURANT_ID,
      ]);
    });
    await closeAppPool();
  });

  it("creates UUID user/session records, rejects client platformRole input, and links restaurant_members", async () => {
    const email = `auth-test-${crypto.randomUUID()}@spicegarden.in`;
    createdEmails.push(email);

    // 1. Attempting to inject platformRole during sign-up must be rejected because input: false
    await expect(
      auth.api.signUpEmail({
        body: {
          name: "Priya Nair",
          email,
          password: "StrongPassword123!",
          phone: "+919811122233",
          // @ts-expect-error verify runtime rejection when client sends platformRole
          platformRole: "platform_admin",
        },
      })
    ).rejects.toThrow(/platformRole is not allowed to be set/i);

    // 2. Legitimate sign-up succeeds with native UUID and platformRole defaulting to null
    const signUpRes = await auth.api.signUpEmail({
      body: {
        name: "Priya Nair",
        email,
        password: "StrongPassword123!",
        phone: "+919811122233",
      },
    });

    expect(z.string().uuid().safeParse(signUpRes.user.id).success).toBe(true);

    // Verify DB user row has UUID ID and NULL platform_role
    const appDb = getAppDb();
    const [dbUser] = await appDb
      .select()
      .from(user)
      .where(eq(user.id, signUpRes.user.id))
      .limit(1);

    expect(dbUser).toBeDefined();
    expect(dbUser!.email).toBe(email);
    expect(dbUser!.phone).toBe("+919811122233");
    expect(dbUser!.platformRole).toBeNull();

    // 2. Sign in and validate session via headers
    const signInResponse = await auth.api.signInEmail({
      body: { email, password: "StrongPassword123!" },
      asResponse: true,
    });
    expect(signInResponse.status).toBe(200);
    const setCookie = signInResponse.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: setCookie! }),
    });
    expect(session?.user.id).toBe(signUpRes.user.id);
    expect(session?.session.token).toBeTruthy();

    // 3. Link Better Auth UUID user to tenant-scoped restaurant_members under RLS
    await withTenantTransaction(AUTH_TEST_RESTAURANT_ID, async (tx) => {
      const [member] = await tx
        .insert(restaurantMembers)
        .values({
          restaurantId: AUTH_TEST_RESTAURANT_ID,
          userId: signUpRes.user.id,
          role: "manager",
          isActive: true,
        })
        .returning();
      expect(member?.userId).toBe(signUpRes.user.id);
      expect(member?.role).toBe("manager");
    });
  });
});
