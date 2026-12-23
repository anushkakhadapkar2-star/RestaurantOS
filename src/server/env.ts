import { z } from "zod";

const booleanFlagSchema = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const optionalNonEmptyString = z
  .string()
  .optional()
  .transform((v) => {
    const trimmed = v?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_SURFACE: z.enum(["customer", "admin", "api"]).default("customer"),
    APP_URL: z.string().url().default("http://localhost:3000"),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
    CUSTOMER_APP_URL: z.string().url().default("http://localhost:3000"),
    ADMIN_APP_URL: z.string().url().default("http://localhost:3001"),
    API_URL: z.string().url().default("http://localhost:4000"),
    NEXT_PUBLIC_API_URL: z.string().url().default("http://localhost:4000"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    ALLOWED_ORIGINS: z.string().optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    TENANT_MODE: z.enum(["single", "multi"]).default("single"),
    DEFAULT_RESTAURANT_SLUG: z.string().min(1).max(80).default("spice-garden"),
    APP_BASE_DOMAIN: z.string().min(1).optional(),
    DEFAULT_COUNTRY_CODE: z.string().length(2).default("IN"),
    DEFAULT_CURRENCY: z.string().length(3).default("INR"),
    DEFAULT_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),

    DATABASE_URL: z.string().min(1),
    DATABASE_MIGRATION_URL: z.string().min(1).optional(),
    DATABASE_WORKER_URL: z.string().min(1).optional(),
    DATABASE_PLATFORM_URL: z.string().min(1).optional(),
    PG_POOL_MAX: z.coerce.number().int().min(1).max(100).default(20),

    BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),

    SEED_OWNER_NAME: z.string().min(1).default("Aarav Sharma"),
    SEED_OWNER_EMAIL: z.string().email().default("owner@spicegarden.in"),
    SEED_OWNER_PASSWORD: z.string().min(8).default("ChangeMe123!"),
    ALLOW_DEV_SEED: booleanFlagSchema,

    // Progressive integrations (optional / disabled by default in Milestone 1)
    FCM_ENABLED: booleanFlagSchema,
    AI_ENABLED: booleanFlagSchema,
    SMTP_ENABLED: booleanFlagSchema,
    PAYMENT_PROVIDER: z.enum(["manual", "stripe", "razorpay"]).default("manual"),
    RAZORPAY_KEY_ID: optionalNonEmptyString,
    RAZORPAY_KEY_SECRET: optionalNonEmptyString,
    RAZORPAY_WEBHOOK_SECRET: optionalNonEmptyString,
    PAYMENT_CREDENTIALS_ENCRYPTION_KEY: optionalNonEmptyString.refine(
      (v) => v === undefined || v.length >= 32,
      "PAYMENT_CREDENTIALS_ENCRYPTION_KEY must be at least 32 characters"
    ),

    // Social OAuth providers (optional; enabled when client ID + secret are set)
    GOOGLE_CLIENT_ID: optionalNonEmptyString,
    GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
    FACEBOOK_CLIENT_ID: optionalNonEmptyString,
    FACEBOOK_CLIENT_SECRET: optionalNonEmptyString,

    // Official Google Gemini API (optional free/paid tier via Google AI Studio)
    GEMINI_API_KEY: optionalNonEmptyString,
    GEMINI_MODEL: optionalNonEmptyString,
  })
  .superRefine((val, ctx) => {
    if (val.TENANT_MODE === "multi" && !val.APP_BASE_DOMAIN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["APP_BASE_DOMAIN"],
        message: "APP_BASE_DOMAIN is required when TENANT_MODE=multi",
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function parseEnv(
  raw: Record<string, string | undefined> = process.env
): AppEnv {
  return envSchema.parse(raw);
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
