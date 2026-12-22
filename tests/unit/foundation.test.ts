import { describe, expect, it } from "vitest";
import { isDishVeg, matchesDietaryFilter } from "@/lib/dietary";
import {
  assertCanManageStaffTarget,
  assertNotRemovingLastOwner,
} from "@/modules/rbac/guards";
import { hasPermission, requirePermission } from "@/modules/rbac/permissions";
import { signRealtimePayload, verifyRealtimeSignature } from "@/modules/realtime/emitter";
import { formatMoney } from "@/modules/tenancy/currency";
import { isRestaurantOpenAt } from "@/modules/tenancy/opening-hours";
import { parseEnv } from "@/server/env";
import { ConflictError, ForbiddenError } from "@/server/errors";

describe("Milestone 1 Unit Foundations", () => {
  it("validates environment config with India-ready defaults and multi-tenant domain guard", () => {
    const parsed = parseEnv({
      DATABASE_URL: "postgresql://restaurantos_app:pw@127.0.0.1:5432/restaurantos",
      BETTER_AUTH_SECRET: "12345678901234567890123456789012",
    });

    expect(parsed.TENANT_MODE).toBe("single");
    expect(parsed.DEFAULT_COUNTRY_CODE).toBe("IN");
    expect(parsed.DEFAULT_CURRENCY).toBe("INR");
    expect(parsed.DEFAULT_TIMEZONE).toBe("Asia/Kolkata");
    expect(parsed.FCM_ENABLED).toBe(false);
    expect(parsed.AI_ENABLED).toBe(false);

    expect(() =>
      parseEnv({
        TENANT_MODE: "multi",
        DATABASE_URL: "postgresql://restaurantos_app:pw@127.0.0.1:5432/restaurantos",
        BETTER_AUTH_SECRET: "12345678901234567890123456789012",
      })
    ).toThrow(/APP_BASE_DOMAIN/);
  });

  it("formats currency accurately for INR (India-first) and configurable currencies", () => {
    expect(formatMoney(29900, "INR", "IN")).toContain("299.00");
    expect(formatMoney(29900, "INR", "IN")).toContain("₹");
    expect(formatMoney(1250, "USD", "US")).toBe("$12.50");
  });

  it("evaluates opening hours in Asia/Kolkata with overrides, split shifts, and overnight rollover", () => {
    // Sunday 0, Monday 1: regular 11:00–23:00 IST; Saturday (6): overnight 18:00–02:00 IST
    const weekly = [
      { dayOfWeek: 1, openTime: "11:00:00", closeTime: "15:00:00", isClosed: false },
      { dayOfWeek: 1, openTime: "18:00:00", closeTime: "23:00:00", isClosed: false },
      { dayOfWeek: 6, openTime: "18:00:00", closeTime: "02:00:00", isClosed: false },
    ];
    const overrides = [
      { overrideDate: "2026-12-14", isClosed: true, openTime: null, closeTime: null },
      { overrideDate: "2026-12-15", isClosed: false, openTime: "12:00:00", closeTime: "14:00:00" },
    ];

    // Monday 2026-12-07 12:30 IST (07:00 UTC) -> open (split shift 1)
    expect(
      isRestaurantOpenAt(weekly, overrides, "Asia/Kolkata", new Date("2026-12-07T07:00:00Z"))
    ).toBe(true);

    // Monday 2026-12-07 16:30 IST (11:00 UTC) -> closed (mid-day break)
    expect(
      isRestaurantOpenAt(weekly, overrides, "Asia/Kolkata", new Date("2026-12-07T11:00:00Z"))
    ).toBe(false);

    // Sunday 2026-12-13 01:30 IST (Saturday 2026-12-12 20:00 UTC) -> open from Saturday's overnight 18:00–02:00 shift
    expect(
      isRestaurantOpenAt(weekly, overrides, "Asia/Kolkata", new Date("2026-12-12T20:00:00Z"))
    ).toBe(true);

    // Monday 2026-12-14 12:30 IST -> closed by holiday override
    expect(
      isRestaurantOpenAt(weekly, overrides, "Asia/Kolkata", new Date("2026-12-14T07:00:00Z"))
    ).toBe(false);

    // Tuesday 2026-12-15 13:00 IST (07:30 UTC) -> open by custom override hours
    expect(
      isRestaurantOpenAt(weekly, overrides, "Asia/Kolkata", new Date("2026-12-15T07:30:00Z"))
    ).toBe(true);
  });

  it("enforces the 7-role RBAC permission matrix and staff hierarchy guards", () => {
    expect(hasPermission("owner", "settings:write_general")).toBe(true);
    expect(hasPermission("manager", "settings:write_general")).toBe(false);
    expect(hasPermission("kitchen", "order:kitchen_prep")).toBe(true);
    expect(hasPermission("kitchen", "payment:refund")).toBe(false);
    expect(hasPermission("cashier", "payment:collect_manual")).toBe(true);
    expect(hasPermission("guest", "menu:read_public")).toBe(true);
    expect(() => requirePermission("customer", "menu:write")).toThrow(ForbiddenError);

    expect(() => assertCanManageStaffTarget("manager", "kitchen")).not.toThrow();
    expect(() => assertCanManageStaffTarget("manager", "owner")).toThrow(ForbiddenError);
    expect(() => assertCanManageStaffTarget("manager", "manager")).toThrow(ForbiddenError);
    expect(() => assertCanManageStaffTarget("owner", "manager")).not.toThrow();

    expect(() => assertNotRemovingLastOwner("owner", "manager", true, 1)).toThrow(ConflictError);
    expect(() => assertNotRemovingLastOwner("owner", "owner", false, 1)).toThrow(ConflictError);
    expect(() => assertNotRemovingLastOwner("owner", "manager", true, 2)).not.toThrow();

    // Expanded platform roles: admin, staff, delivery_partner
    expect(hasPermission("admin", "payroll:write")).toBe(true);
    expect(hasPermission("staff", "tables:pos_collect")).toBe(true);
    expect(hasPermission("staff", "payroll:write")).toBe(false);
    expect(hasPermission("delivery_partner", "delivery:partner_workspace")).toBe(true);
    expect(hasPermission("delivery_partner", "order:read_tenant_all")).toBe(false);
    expect(() => assertCanManageStaffTarget("manager", "delivery_partner")).not.toThrow();
    expect(() => assertCanManageStaffTarget("manager", "admin")).toThrow(ForbiddenError);
  });

  it("verifies HMAC-signed realtime bridge payloads securely", () => {
    const body = JSON.stringify({ restaurantId: "r1", rooms: ["r1"], event: "order:created", data: {} });
    const secret = "dev_only_replace_with_32_byte_cryptographic_secret_value";
    const sig = signRealtimePayload(body, secret);
    expect(verifyRealtimeSignature(body, sig, secret)).toBe(true);
    expect(verifyRealtimeSignature(body + " ", sig, secret)).toBe(false);
    expect(verifyRealtimeSignature(body, "invalid", secret)).toBe(false);
  });

  it("filters Veg and Non-Veg dishes consistently across dietary selections", () => {
    const paneer = { dietaryTags: ["vegetarian", "gluten_free"] };
    const tofu = { dietaryTags: ["vegan"] };
    const biryani = { dietaryTags: ["gluten_free"] };

    expect(isDishVeg(paneer)).toBe(true);
    expect(isDishVeg(tofu)).toBe(true);
    expect(isDishVeg(biryani)).toBe(false);

    expect(matchesDietaryFilter(paneer, "all")).toBe(true);
    expect(matchesDietaryFilter(biryani, "all")).toBe(true);

    expect(matchesDietaryFilter(paneer, "veg")).toBe(true);
    expect(matchesDietaryFilter(tofu, "veg")).toBe(true);
    expect(matchesDietaryFilter(biryani, "veg")).toBe(false);

    expect(matchesDietaryFilter(paneer, "non_veg")).toBe(false);
    expect(matchesDietaryFilter(biryani, "non_veg")).toBe(true);
  });
});
