CREATE TYPE "public"."device_type_enum" AS ENUM('web_customer', 'web_admin', 'tablet_kds');--> statement-breakpoint
CREATE TYPE "public"."discount_type_enum" AS ENUM('percentage', 'fixed_amount');--> statement-breakpoint
CREATE TYPE "public"."inventory_reason_enum" AS ENUM('restock', 'order_deduct', 'order_restore', 'manual_adjust', 'waste');--> statement-breakpoint
CREATE TYPE "public"."item_prep_status_enum" AS ENUM('pending', 'preparing', 'ready');--> statement-breakpoint
CREATE TYPE "public"."notification_channel_enum" AS ENUM('fcm', 'socket', 'console');--> statement-breakpoint
CREATE TYPE "public"."notification_status_enum" AS ENUM('queued', 'sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."order_status_enum" AS ENUM('pending', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_type_enum" AS ENUM('dine_in', 'takeaway', 'delivery');--> statement-breakpoint
CREATE TYPE "public"."outbox_status_enum" AS ENUM('pending', 'processing', 'published', 'failed');--> statement-breakpoint
CREATE TYPE "public"."payment_method_enum" AS ENUM('pay_at_counter', 'cash_on_delivery', 'card_online');--> statement-breakpoint
CREATE TYPE "public"."payment_status_enum" AS ENUM('unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded');--> statement-breakpoint
CREATE TYPE "public"."platform_role_enum" AS ENUM('platform_admin');--> statement-breakpoint
CREATE TYPE "public"."refund_status_enum" AS ENUM('pending', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."staff_role_enum" AS ENUM('owner', 'manager', 'kitchen', 'cashier');--> statement-breakpoint
CREATE TYPE "public"."webhook_processing_status_enum" AS ENUM('received', 'processed', 'ignored', 'failed');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" uuid NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"phone" text,
	"platform_role" text,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "operating_hour_overrides" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"override_date" date NOT NULL,
	"is_closed" boolean DEFAULT true NOT NULL,
	"open_time" time,
	"close_time" time,
	"reason" varchar(200),
	CONSTRAINT "uq_operating_hour_overrides_date" UNIQUE("restaurant_id","override_date")
);
--> statement-breakpoint
CREATE TABLE "operating_hours" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"open_time" time NOT NULL,
	"close_time" time NOT NULL,
	"is_closed" boolean DEFAULT false NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "chk_operating_hours_dow" CHECK ("operating_hours"."day_of_week" BETWEEN 0 AND 6),
	CONSTRAINT "chk_operating_hours_times" CHECK ("operating_hours"."is_closed" = true OR "operating_hours"."open_time" <> "operating_hours"."close_time")
);
--> statement-breakpoint
CREATE TABLE "restaurant_domains" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"domain" varchar(255) NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_restaurant_domains_domain" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "restaurant_members" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "staff_role_enum" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"invited_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_restaurant_members_user" UNIQUE("restaurant_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "restaurant_settings" (
	"restaurant_id" uuid PRIMARY KEY NOT NULL,
	"tax_rate_bps" integer DEFAULT 0 NOT NULL,
	"tax_inclusive" boolean DEFAULT false NOT NULL,
	"service_charge_bps" integer DEFAULT 0 NOT NULL,
	"delivery_fee_minor" integer DEFAULT 0 NOT NULL,
	"min_delivery_order_minor" integer DEFAULT 0 NOT NULL,
	"free_delivery_threshold_minor" integer,
	"delivery_radius_km" numeric(6, 2),
	"estimated_prep_minutes" integer DEFAULT 20 NOT NULL,
	"accepting_orders" boolean DEFAULT true NOT NULL,
	"kitchen_busy_mode" boolean DEFAULT false NOT NULL,
	"busy_extra_minutes" integer DEFAULT 15 NOT NULL,
	"enabled_order_types" "order_type_enum"[] DEFAULT ARRAY['dine_in','takeaway','delivery']::public.order_type_enum[] NOT NULL,
	"auto_accept_orders" boolean DEFAULT false NOT NULL,
	"allow_guest_checkout" boolean DEFAULT true NOT NULL,
	"customer_cancel_grace_seconds" integer DEFAULT 120 NOT NULL,
	"next_order_seq" bigint DEFAULT 1000 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_settings_tax_bps" CHECK ("restaurant_settings"."tax_rate_bps" >= 0 AND "restaurant_settings"."tax_rate_bps" <= 5000),
	CONSTRAINT "chk_settings_service_bps" CHECK ("restaurant_settings"."service_charge_bps" >= 0 AND "restaurant_settings"."service_charge_bps" <= 3000),
	CONSTRAINT "chk_settings_delivery_fee" CHECK ("restaurant_settings"."delivery_fee_minor" >= 0),
	CONSTRAINT "chk_settings_min_delivery" CHECK ("restaurant_settings"."min_delivery_order_minor" >= 0),
	CONSTRAINT "chk_settings_prep_minutes" CHECK ("restaurant_settings"."estimated_prep_minutes" > 0),
	CONSTRAINT "chk_settings_busy_minutes" CHECK ("restaurant_settings"."busy_extra_minutes" >= 0),
	CONSTRAINT "chk_settings_cancel_grace" CHECK ("restaurant_settings"."customer_cancel_grace_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "restaurants" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"slug" varchar(80) NOT NULL,
	"name" varchar(160) NOT NULL,
	"legal_name" varchar(200),
	"description" text,
	"phone" varchar(32),
	"email" varchar(255),
	"address_line1" varchar(255),
	"address_line2" varchar(255),
	"city" varchar(100),
	"state" varchar(100),
	"postal_code" varchar(32),
	"country_code" char(2) DEFAULT 'IN' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"currency" char(3) DEFAULT 'INR' NOT NULL,
	"logo_key" varchar(512),
	"banner_key" varchar(512),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_restaurants_slug" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "staff_invitations" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" "staff_role_enum" NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_staff_invitations_token" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "customer_addresses" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"customer_profile_id" uuid NOT NULL,
	"label" varchar(60) DEFAULT 'Home' NOT NULL,
	"line1" varchar(255) NOT NULL,
	"line2" varchar(255),
	"city" varchar(100) NOT NULL,
	"state" varchar(100),
	"postal_code" varchar(32) NOT NULL,
	"delivery_notes" varchar(300),
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_profiles" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"user_id" uuid,
	"name" varchar(120) NOT NULL,
	"email" varchar(255),
	"phone" varchar(32),
	"internal_notes" text,
	"is_blocked" boolean DEFAULT false NOT NULL,
	"total_orders" integer DEFAULT 0 NOT NULL,
	"total_spent_minor" bigint DEFAULT 0 NOT NULL,
	"last_order_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_customer_profiles_restaurant_id" UNIQUE("restaurant_id","id")
);
--> statement-breakpoint
CREATE TABLE "dining_tables" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"table_number" varchar(32) NOT NULL,
	"label" varchar(80),
	"zone" varchar(80) DEFAULT 'Main' NOT NULL,
	"capacity" smallint DEFAULT 4 NOT NULL,
	"qr_token" varchar(64) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_dining_tables_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_dining_tables_number" UNIQUE("restaurant_id","table_number"),
	CONSTRAINT "uq_dining_tables_qr_token" UNIQUE("restaurant_id","qr_token"),
	CONSTRAINT "chk_dining_tables_capacity" CHECK ("dining_tables"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"description" text,
	"image_key" varchar(512),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_categories_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_categories_slug" UNIQUE("restaurant_id","slug")
);
--> statement-breakpoint
CREATE TABLE "dish_inventory" (
	"dish_id" uuid PRIMARY KEY NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"stock_quantity" integer DEFAULT 0 NOT NULL,
	"low_stock_threshold" integer DEFAULT 5 NOT NULL,
	"auto_disable_on_zero" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_dish_inventory_qty" CHECK ("dish_inventory"."stock_quantity" >= 0),
	CONSTRAINT "chk_dish_inventory_threshold" CHECK ("dish_inventory"."low_stock_threshold" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dish_modifier_groups" (
	"restaurant_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"modifier_group_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "pk_dish_modifier_groups" PRIMARY KEY("restaurant_id","dish_id","modifier_group_id")
);
--> statement-breakpoint
CREATE TABLE "dish_variants" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"price_delta_minor" integer DEFAULT 0 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "uq_dish_variants_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_dish_variants_restaurant_dish_id" UNIQUE("restaurant_id","dish_id","id")
);
--> statement-breakpoint
CREATE TABLE "dishes" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"slug" varchar(160) NOT NULL,
	"description" text,
	"price_minor" integer NOT NULL,
	"image_key" varchar(512),
	"prep_minutes" integer DEFAULT 15 NOT NULL,
	"calories" integer,
	"spice_level" smallint DEFAULT 0 NOT NULL,
	"dietary_tags" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"allergens" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"is_featured" boolean DEFAULT false NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"track_inventory" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"search_vector" "tsvector" GENERATED ALWAYS AS (pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(name, '')), 'A') || pg_catalog.setweight(pg_catalog.to_tsvector('english', COALESCE(description, '')), 'B')) STORED,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_dishes_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "chk_dishes_price" CHECK ("dishes"."price_minor" >= 0),
	CONSTRAINT "chk_dishes_prep" CHECK ("dishes"."prep_minutes" > 0),
	CONSTRAINT "chk_dishes_spice" CHECK ("dishes"."spice_level" BETWEEN 0 AND 5)
);
--> statement-breakpoint
CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"reason" "inventory_reason_enum" NOT NULL,
	"reference_order_id" uuid,
	"note" varchar(255),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_inv_movements_balance" CHECK ("inventory_movements"."balance_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "modifier_groups" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"min_select" smallint DEFAULT 0 NOT NULL,
	"max_select" smallint DEFAULT 1 NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_modifier_groups_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "chk_modifier_groups_bounds" CHECK ("modifier_groups"."min_select" >= 0 AND "modifier_groups"."max_select" >= "modifier_groups"."min_select")
);
--> statement-breakpoint
CREATE TABLE "modifier_options" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"price_delta_minor" integer DEFAULT 0 NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "uq_modifier_options_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_modifier_options_restaurant_group_id" UNIQUE("restaurant_id","group_id","id")
);
--> statement-breakpoint
CREATE TABLE "cart_item_modifiers" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"cart_item_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"modifier_group_id" uuid NOT NULL,
	"modifier_option_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cart_item_mods_item_opt" UNIQUE("cart_item_id","modifier_option_id")
);
--> statement-breakpoint
CREATE TABLE "cart_items" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"cart_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"variant_id" uuid,
	"quantity" integer NOT NULL,
	"special_instructions" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cart_items_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_cart_items_restaurant_id_dish" UNIQUE("restaurant_id","id","dish_id"),
	CONSTRAINT "chk_cart_items_variant_requires_dish" CHECK ("cart_items"."variant_id" IS NULL OR "cart_items"."dish_id" IS NOT NULL),
	CONSTRAINT "chk_cart_items_qty" CHECK ("cart_items"."quantity" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE "carts" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"user_id" uuid,
	"guest_token_hash" varchar(128),
	"order_type" "order_type_enum" DEFAULT 'dine_in' NOT NULL,
	"dining_table_id" uuid,
	"applied_coupon_code" varchar(40),
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_carts_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "chk_carts_owner_present" CHECK ("carts"."user_id" IS NOT NULL OR "carts"."guest_token_hash" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "coupon_redemptions" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"coupon_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"user_id" uuid,
	"customer_email" varchar(255),
	"discount_applied_minor" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_coupon_redemptions_order" UNIQUE("order_id"),
	CONSTRAINT "chk_coupon_redemptions_discount" CHECK ("coupon_redemptions"."discount_applied_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"code" varchar(40) NOT NULL,
	"description" varchar(255),
	"discount_type" "discount_type_enum" NOT NULL,
	"discount_value" integer NOT NULL,
	"min_order_minor" integer DEFAULT 0 NOT NULL,
	"max_discount_minor" integer,
	"max_total_uses" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"max_uses_per_customer" integer DEFAULT 1 NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_until" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_coupons_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_coupons_code" UNIQUE("restaurant_id","code"),
	CONSTRAINT "chk_coupons_discount_val" CHECK ("coupons"."discount_value" > 0),
	CONSTRAINT "chk_coupons_min_order" CHECK ("coupons"."min_order_minor" >= 0),
	CONSTRAINT "chk_coupons_max_discount" CHECK ("coupons"."max_discount_minor" IS NULL OR "coupons"."max_discount_minor" > 0),
	CONSTRAINT "chk_coupons_dates" CHECK ("coupons"."valid_until" > "coupons"."valid_from"),
	CONSTRAINT "chk_coupons_usage_bounds" CHECK ("coupons"."used_count" >= 0 AND ("coupons"."max_total_uses" IS NULL OR "coupons"."used_count" <= "coupons"."max_total_uses"))
);
--> statement-breakpoint
CREATE TABLE "order_item_modifiers" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"modifier_group_id" uuid,
	"modifier_option_id" uuid,
	"group_name_snapshot" varchar(120) NOT NULL,
	"option_name_snapshot" varchar(120) NOT NULL,
	"price_delta_minor" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "chk_order_item_mods_option_requires_group" CHECK ("order_item_modifiers"."modifier_option_id" IS NULL OR "order_item_modifiers"."modifier_group_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"dish_id" uuid,
	"variant_id" uuid,
	"dish_name_snapshot" varchar(160) NOT NULL,
	"variant_name_snapshot" varchar(100),
	"unit_base_price_minor" integer NOT NULL,
	"unit_modifiers_total_minor" integer DEFAULT 0 NOT NULL,
	"quantity" integer NOT NULL,
	"line_total_minor" integer NOT NULL,
	"special_instructions" varchar(300),
	"prep_status" "item_prep_status_enum" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_order_items_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "chk_order_items_variant_requires_dish" CHECK ("order_items"."variant_id" IS NULL OR "order_items"."dish_id" IS NOT NULL),
	CONSTRAINT "chk_order_items_qty_total" CHECK ("order_items"."quantity" > 0 AND "order_items"."unit_base_price_minor" >= 0 AND "order_items"."line_total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_status_events" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" "order_status_enum",
	"to_status" "order_status_enum" NOT NULL,
	"actor_user_id" uuid,
	"actor_role" varchar(32) NOT NULL,
	"note" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_number" varchar(32) NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"customer_profile_id" uuid,
	"user_id" uuid,
	"guest_tracking_token_hash" varchar(128),
	"order_type" "order_type_enum" NOT NULL,
	"dining_table_id" uuid,
	"table_number_snapshot" varchar(32),
	"status" "order_status_enum" DEFAULT 'pending' NOT NULL,
	"payment_status" "payment_status_enum" DEFAULT 'unpaid' NOT NULL,
	"payment_method" "payment_method_enum" NOT NULL,
	"subtotal_minor" integer NOT NULL,
	"discount_minor" integer DEFAULT 0 NOT NULL,
	"tax_minor" integer DEFAULT 0 NOT NULL,
	"service_charge_minor" integer DEFAULT 0 NOT NULL,
	"delivery_fee_minor" integer DEFAULT 0 NOT NULL,
	"total_minor" integer NOT NULL,
	"coupon_code_snapshot" varchar(40),
	"customer_name_snapshot" varchar(120) NOT NULL,
	"customer_phone_snapshot" varchar(32) NOT NULL,
	"customer_email_snapshot" varchar(255),
	"delivery_address_snapshot" jsonb,
	"special_instructions" text,
	"scheduled_for" timestamp with time zone,
	"estimated_ready_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"preparing_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancellation_reason" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_orders_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_orders_number" UNIQUE("restaurant_id","order_number"),
	CONSTRAINT "uq_orders_idempotency" UNIQUE("restaurant_id","idempotency_key"),
	CONSTRAINT "chk_orders_amounts" CHECK ("orders"."subtotal_minor" >= 0 AND "orders"."discount_minor" >= 0 AND "orders"."tax_minor" >= 0 AND "orders"."service_charge_minor" >= 0 AND "orders"."delivery_fee_minor" >= 0 AND "orders"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "payment_refunds" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"provider_refund_id" varchar(255),
	"idempotency_key" varchar(128) NOT NULL,
	"amount_minor" integer NOT NULL,
	"reason" varchar(300) NOT NULL,
	"status" "refund_status_enum" DEFAULT 'pending' NOT NULL,
	"initiated_by_user_id" uuid,
	"raw_metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_payment_refunds_idempotency" UNIQUE("restaurant_id","idempotency_key"),
	CONSTRAINT "chk_payment_refunds_amount" CHECK ("payment_refunds"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "payment_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"provider_event_id" varchar(255) NOT NULL,
	"event_type" varchar(120) NOT NULL,
	"payment_id" uuid,
	"order_id" uuid,
	"signature_verified" boolean DEFAULT false NOT NULL,
	"processing_status" "webhook_processing_status_enum" DEFAULT 'received' NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"payload_hash" char(64) NOT NULL,
	"payload" jsonb NOT NULL,
	"error_message" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "uq_webhook_provider_event" UNIQUE("provider","provider_event_id")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"provider_transaction_id" varchar(255),
	"idempotency_key" varchar(128),
	"method" "payment_method_enum" NOT NULL,
	"amount_minor" integer NOT NULL,
	"refunded_amount_minor" integer DEFAULT 0 NOT NULL,
	"currency" char(3) NOT NULL,
	"status" "payment_status_enum" NOT NULL,
	"recorded_by_user_id" uuid,
	"raw_metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_payments_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "chk_payments_amount" CHECK ("payments"."amount_minor" >= 0),
	CONSTRAINT "chk_payments_refund_ceiling" CHECK ("payments"."refunded_amount_minor" >= 0 AND "payments"."refunded_amount_minor" <= "payments"."amount_minor")
);
--> statement-breakpoint
CREATE TABLE "restaurant_payment_configs" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"is_enabled" boolean DEFAULT false NOT NULL,
	"key_id_public" varchar(255),
	"api_secret_ciphertext" text,
	"webhook_secret_ciphertext" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_restaurant_payment_configs_provider" UNIQUE("restaurant_id","provider"),
	CONSTRAINT "chk_payment_configs_key_version" CHECK ("restaurant_payment_configs"."key_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid,
	"actor_user_id" uuid,
	"actor_role" varchar(32) NOT NULL,
	"action" varchar(100) NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"resource_id" uuid,
	"metadata" jsonb,
	"ip_address" varchar(64),
	"user_agent" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_logs" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" uuid,
	"channel" "notification_channel_enum" NOT NULL,
	"event_type" varchar(80) NOT NULL,
	"recipient_ref" varchar(255),
	"status" "notification_status_enum" NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"aggregate_type" varchar(64) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"event_type" varchar(80) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status_enum" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"user_id" uuid,
	"guest_tracking_token_hash" varchar(128),
	"device_type" "device_type_enum" NOT NULL,
	"fcm_token" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_push_subscriptions_token" UNIQUE("restaurant_id","fcm_token")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operating_hour_overrides" ADD CONSTRAINT "operating_hour_overrides_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operating_hours" ADD CONSTRAINT "operating_hours_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_domains" ADD CONSTRAINT "restaurant_domains_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_members" ADD CONSTRAINT "restaurant_members_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_members" ADD CONSTRAINT "restaurant_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_members" ADD CONSTRAINT "restaurant_members_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_settings" ADD CONSTRAINT "restaurant_settings_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_addresses" ADD CONSTRAINT "fk_customer_addresses_profile" FOREIGN KEY ("restaurant_id","customer_profile_id") REFERENCES "public"."customer_profiles"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_inventory" ADD CONSTRAINT "dish_inventory_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_inventory" ADD CONSTRAINT "fk_dish_inventory_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_modifier_groups" ADD CONSTRAINT "dish_modifier_groups_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_modifier_groups" ADD CONSTRAINT "fk_dish_mod_groups_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_modifier_groups" ADD CONSTRAINT "fk_dish_mod_groups_group" FOREIGN KEY ("restaurant_id","modifier_group_id") REFERENCES "public"."modifier_groups"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_variants" ADD CONSTRAINT "dish_variants_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_variants" ADD CONSTRAINT "fk_dish_variants_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "fk_dishes_category" FOREIGN KEY ("restaurant_id","category_id") REFERENCES "public"."categories"("restaurant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "fk_inv_movements_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "fk_inv_movements_order" FOREIGN KEY ("restaurant_id","reference_order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_groups" ADD CONSTRAINT "modifier_groups_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_options" ADD CONSTRAINT "modifier_options_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_options" ADD CONSTRAINT "fk_modifier_options_group" FOREIGN KEY ("restaurant_id","group_id") REFERENCES "public"."modifier_groups"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_item_modifiers" ADD CONSTRAINT "cart_item_modifiers_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_item_modifiers" ADD CONSTRAINT "fk_cart_item_mods_item" FOREIGN KEY ("restaurant_id","cart_item_id","dish_id") REFERENCES "public"."cart_items"("restaurant_id","id","dish_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_item_modifiers" ADD CONSTRAINT "fk_cart_item_mods_dish_group" FOREIGN KEY ("restaurant_id","dish_id","modifier_group_id") REFERENCES "public"."dish_modifier_groups"("restaurant_id","dish_id","modifier_group_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_item_modifiers" ADD CONSTRAINT "fk_cart_item_mods_option" FOREIGN KEY ("restaurant_id","modifier_group_id","modifier_option_id") REFERENCES "public"."modifier_options"("restaurant_id","group_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "fk_cart_items_cart" FOREIGN KEY ("restaurant_id","cart_id") REFERENCES "public"."carts"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "fk_cart_items_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "fk_cart_items_variant" FOREIGN KEY ("restaurant_id","dish_id","variant_id") REFERENCES "public"."dish_variants"("restaurant_id","dish_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "fk_carts_table" FOREIGN KEY ("restaurant_id","dining_table_id") REFERENCES "public"."dining_tables"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "fk_coupon_redemptions_coupon" FOREIGN KEY ("restaurant_id","coupon_id") REFERENCES "public"."coupons"("restaurant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "fk_coupon_redemptions_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "fk_order_item_mods_item" FOREIGN KEY ("restaurant_id","order_item_id") REFERENCES "public"."order_items"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "fk_order_item_mods_group" FOREIGN KEY ("restaurant_id","modifier_group_id") REFERENCES "public"."modifier_groups"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "fk_order_item_mods_option" FOREIGN KEY ("restaurant_id","modifier_group_id","modifier_option_id") REFERENCES "public"."modifier_options"("restaurant_id","group_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_dish" FOREIGN KEY ("restaurant_id","dish_id") REFERENCES "public"."dishes"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "fk_order_items_variant" FOREIGN KEY ("restaurant_id","dish_id","variant_id") REFERENCES "public"."dish_variants"("restaurant_id","dish_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "fk_order_status_events_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_customer_profile" FOREIGN KEY ("restaurant_id","customer_profile_id") REFERENCES "public"."customer_profiles"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_table" FOREIGN KEY ("restaurant_id","dining_table_id") REFERENCES "public"."dining_tables"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_initiated_by_user_id_user_id_fk" FOREIGN KEY ("initiated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refunds" ADD CONSTRAINT "fk_payment_refunds_payment" FOREIGN KEY ("restaurant_id","payment_id") REFERENCES "public"."payments"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refunds" ADD CONSTRAINT "fk_payment_refunds_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "payment_webhook_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "fk_webhook_payment" FOREIGN KEY ("restaurant_id","payment_id") REFERENCES "public"."payments"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_webhook_events" ADD CONSTRAINT "fk_webhook_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "fk_payments_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "restaurant_payment_configs" ADD CONSTRAINT "restaurant_payment_configs_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_logs" ADD CONSTRAINT "fk_notif_logs_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "idx_operating_hours_lookup" ON "operating_hours" USING btree ("restaurant_id","day_of_week","sort_order");--> statement-breakpoint
CREATE INDEX "idx_restaurant_domains_primary" ON "restaurant_domains" USING btree ("restaurant_id","is_primary");--> statement-breakpoint
CREATE INDEX "idx_restaurant_members_role" ON "restaurant_members" USING btree ("restaurant_id","role","is_active");--> statement-breakpoint
CREATE INDEX "idx_restaurants_active" ON "restaurants" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_staff_invitations_email" ON "staff_invitations" USING btree ("restaurant_id","email");--> statement-breakpoint
CREATE INDEX "idx_customer_addresses_profile" ON "customer_addresses" USING btree ("restaurant_id","customer_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customer_profiles_user" ON "customer_profiles" USING btree ("restaurant_id","user_id") WHERE "customer_profiles"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_customer_profiles_email" ON "customer_profiles" USING btree ("restaurant_id","email");--> statement-breakpoint
CREATE INDEX "idx_customer_profiles_phone" ON "customer_profiles" USING btree ("restaurant_id","phone");--> statement-breakpoint
CREATE INDEX "idx_dining_tables_active" ON "dining_tables" USING btree ("restaurant_id","is_active","zone");--> statement-breakpoint
CREATE INDEX "idx_categories_active" ON "categories" USING btree ("restaurant_id","is_active","sort_order");--> statement-breakpoint
CREATE INDEX "idx_dish_inventory_stock" ON "dish_inventory" USING btree ("restaurant_id","stock_quantity");--> statement-breakpoint
CREATE INDEX "idx_dish_mod_groups_dish" ON "dish_modifier_groups" USING btree ("restaurant_id","dish_id");--> statement-breakpoint
CREATE INDEX "idx_dish_variants_dish" ON "dish_variants" USING btree ("restaurant_id","dish_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_dishes_slug_active" ON "dishes" USING btree ("restaurant_id","slug") WHERE "dishes"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_dishes_category" ON "dishes" USING btree ("restaurant_id","category_id","is_available","sort_order");--> statement-breakpoint
CREATE INDEX "idx_dishes_search_vector" ON "dishes" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "idx_dishes_name_trgm" ON "dishes" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "idx_dishes_dietary" ON "dishes" USING gin ("dietary_tags");--> statement-breakpoint
CREATE INDEX "idx_inv_movements_dish" ON "inventory_movements" USING btree ("restaurant_id","dish_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_modifier_groups_restaurant" ON "modifier_groups" USING btree ("restaurant_id");--> statement-breakpoint
CREATE INDEX "idx_modifier_options_group" ON "modifier_options" USING btree ("restaurant_id","group_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_cart_item_mods_item" ON "cart_item_modifiers" USING btree ("restaurant_id","cart_item_id");--> statement-breakpoint
CREATE INDEX "idx_cart_items_cart" ON "cart_items" USING btree ("restaurant_id","cart_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_carts_user" ON "carts" USING btree ("restaurant_id","user_id") WHERE "carts"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_carts_guest" ON "carts" USING btree ("restaurant_id","guest_token_hash") WHERE "carts"."guest_token_hash" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_carts_expires" ON "carts" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_coupon_redemptions_user" ON "coupon_redemptions" USING btree ("restaurant_id","coupon_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_coupon_redemptions_email" ON "coupon_redemptions" USING btree ("restaurant_id","coupon_id","customer_email");--> statement-breakpoint
CREATE INDEX "idx_coupons_active" ON "coupons" USING btree ("restaurant_id","is_active","valid_from","valid_until");--> statement-breakpoint
CREATE INDEX "idx_order_item_mods_item" ON "order_item_modifiers" USING btree ("restaurant_id","order_item_id");--> statement-breakpoint
CREATE INDEX "idx_order_items_order" ON "order_items" USING btree ("restaurant_id","order_id");--> statement-breakpoint
CREATE INDEX "idx_order_status_events_order" ON "order_status_events" USING btree ("restaurant_id","order_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_status" ON "orders" USING btree ("restaurant_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_user" ON "orders" USING btree ("restaurant_id","user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_orders_guest_token" ON "orders" USING btree ("restaurant_id","guest_tracking_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payment_refunds_provider_ref" ON "payment_refunds" USING btree ("provider","provider_refund_id") WHERE "payment_refunds"."provider_refund_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_payment_refunds_payment" ON "payment_refunds" USING btree ("restaurant_id","payment_id","status");--> statement-breakpoint
CREATE INDEX "idx_webhook_events_status" ON "payment_webhook_events" USING btree ("provider","processing_status","received_at");--> statement-breakpoint
CREATE INDEX "idx_webhook_events_order" ON "payment_webhook_events" USING btree ("restaurant_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payments_idempotency" ON "payments" USING btree ("restaurant_id","idempotency_key") WHERE "payments"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payments_provider_tx" ON "payments" USING btree ("provider","provider_transaction_id") WHERE "payments"."provider_transaction_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_payments_order" ON "payments" USING btree ("restaurant_id","order_id");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_restaurant" ON "audit_logs" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_resource" ON "audit_logs" USING btree ("restaurant_id","resource_type","resource_id");--> statement-breakpoint
CREATE INDEX "idx_notif_logs_order" ON "notification_logs" USING btree ("restaurant_id","order_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_outbox_pending" ON "outbox_events" USING btree ("status","next_attempt_at","id") WHERE "outbox_events"."status" IN ('pending', 'processing');--> statement-breakpoint
CREATE INDEX "idx_outbox_restaurant" ON "outbox_events" USING btree ("restaurant_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_push_subscriptions_user" ON "push_subscriptions" USING btree ("restaurant_id","user_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_push_subscriptions_device" ON "push_subscriptions" USING btree ("restaurant_id","device_type","is_active");