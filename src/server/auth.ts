import "dotenv/config";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getAppDb } from "@/db";
import * as schema from "@/db/schema";
import {
  getAdminAppUrl,
  getAllowedOrigins,
  getApiAppUrl,
  getAppSurface,
  getCustomerAppUrl,
} from "@/lib/surface";
import { getEnv } from "@/server/env";

const env = getEnv();
const runtimeSurface = getAppSurface();

function createAuthInstance(targetSurface: "customer" | "admin", withNextCookies: boolean) {
  const baseUrl =
    runtimeSurface === "api"
      ? getApiAppUrl()
      : targetSurface === "admin"
        ? process.env.BETTER_AUTH_URL || getAdminAppUrl()
        : process.env.BETTER_AUTH_URL || getCustomerAppUrl();

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: baseUrl,
    trustedOrigins: getAllowedOrigins(),
    database: drizzleAdapter(getAppDb(), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
      ...(env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET
        ? {
            facebook: {
              clientId: env.FACEBOOK_CLIENT_ID,
              clientSecret: env.FACEBOOK_CLIENT_SECRET,
            },
          }
        : {}),
    },
    user: {
      additionalFields: {
        phone: {
          type: "string",
          required: false,
          input: true,
        },
        platformRole: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    advanced: {
      cookiePrefix: targetSurface === "admin" ? "ros_admin" : "ros_customer",
      database: {
        generateId: "uuid",
      },
      useSecureCookies: env.NODE_ENV === "production",
    },
    plugins: withNextCookies ? [nextCookies()] : [],
  });
}

export const customerAuth = createAuthInstance("customer", runtimeSurface !== "api");
export const adminAuth = createAuthInstance("admin", runtimeSurface !== "api");

export function getAuthForSurface(target: "customer" | "admin") {
  return target === "admin" ? adminAuth : customerAuth;
}

export const auth = runtimeSurface === "admin" ? adminAuth : customerAuth;
