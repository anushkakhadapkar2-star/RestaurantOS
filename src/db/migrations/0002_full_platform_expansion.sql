CREATE TYPE "public"."attendance_status_enum" AS ENUM('present', 'absent', 'half_day', 'paid_leave', 'unpaid_leave', 'weekly_off', 'holiday');--> statement-breakpoint
CREATE TYPE "public"."delivery_assignment_status_enum" AS ENUM('assigned', 'picked_up', 'on_the_way', 'arriving_soon', 'delivered', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."leave_status_enum" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."payroll_status_enum" AS ENUM('draft', 'finalized', 'paid');--> statement-breakpoint
CREATE TYPE "public"."table_operational_status_enum" AS ENUM('available', 'occupied', 'order_placed', 'bill_requested', 'payment_pending', 'partially_paid', 'paid', 'reserved');--> statement-breakpoint
CREATE TYPE "public"."table_session_status_enum" AS ENUM('open', 'bill_requested', 'partially_paid', 'completed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."order_status_enum" ADD VALUE 'served' BEFORE 'out_for_delivery';--> statement-breakpoint
ALTER TYPE "public"."payment_method_enum" ADD VALUE 'cash';--> statement-breakpoint
ALTER TYPE "public"."payment_method_enum" ADD VALUE 'upi';--> statement-breakpoint
ALTER TYPE "public"."payment_status_enum" ADD VALUE 'partially_paid' BEFORE 'paid';--> statement-breakpoint
ALTER TYPE "public"."staff_role_enum" ADD VALUE 'admin' BEFORE 'manager';--> statement-breakpoint
ALTER TYPE "public"."staff_role_enum" ADD VALUE 'staff' BEFORE 'kitchen';--> statement-breakpoint
ALTER TYPE "public"."staff_role_enum" ADD VALUE 'delivery_partner';--> statement-breakpoint
CREATE TABLE "table_sessions" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"dining_table_id" uuid NOT NULL,
	"table_number_snapshot" varchar(32) NOT NULL,
	"session_code" varchar(40) NOT NULL,
	"session_token_hash" varchar(128) NOT NULL,
	"guest_name" varchar(120),
	"guest_phone" varchar(32),
	"guest_user_id" uuid,
	"status" "table_session_status_enum" DEFAULT 'open' NOT NULL,
	"total_amount_minor" integer DEFAULT 0 NOT NULL,
	"paid_amount_minor" integer DEFAULT 0 NOT NULL,
	"bill_requested_at" timestamp with time zone,
	"settled_at" timestamp with time zone,
	"thank_you_shown_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_table_sessions_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_table_sessions_code" UNIQUE("restaurant_id","session_code"),
	CONSTRAINT "chk_table_sessions_amounts" CHECK ("table_sessions"."total_amount_minor" >= 0 AND "table_sessions"."paid_amount_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_assignments" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"partner_member_id" uuid NOT NULL,
	"partner_user_id" uuid,
	"partner_name_snapshot" varchar(120) NOT NULL,
	"partner_phone_snapshot" varchar(32) NOT NULL,
	"status" "delivery_assignment_status_enum" DEFAULT 'assigned' NOT NULL,
	"assigned_by_user_id" uuid,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"picked_up_at" timestamp with time zone,
	"on_the_way_at" timestamp with time zone,
	"arriving_soon_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cod_expected_minor" integer DEFAULT 0 NOT NULL,
	"cod_collected_minor" integer DEFAULT 0 NOT NULL,
	"cod_collected_at" timestamp with time zone,
	"notes" varchar(300),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_delivery_assignments_restaurant_id" UNIQUE("restaurant_id","id"),
	CONSTRAINT "uq_delivery_assignments_order" UNIQUE("restaurant_id","order_id"),
	CONSTRAINT "chk_delivery_assignments_cod" CHECK ("delivery_assignments"."cod_expected_minor" >= 0 AND "delivery_assignments"."cod_collected_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_locations" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"partner_member_id" uuid NOT NULL,
	"latitude" numeric(9, 6) NOT NULL,
	"longitude" numeric(9, 6) NOT NULL,
	"accuracy_meters" integer,
	"heading_deg" smallint,
	"speed_kmh" numeric(5, 1),
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"holiday_date" date NOT NULL,
	"name" varchar(160) NOT NULL,
	"is_paid" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_holidays_date" UNIQUE("restaurant_id","holiday_date")
);
--> statement-breakpoint
CREATE TABLE "leave_records" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"is_paid" boolean DEFAULT true NOT NULL,
	"reason" varchar(300) NOT NULL,
	"status" "leave_status_enum" DEFAULT 'approved' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_leave_dates" CHECK ("leave_records"."end_date" >= "leave_records"."start_date")
);
--> statement-breakpoint
CREATE TABLE "payroll_records" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"period_year" smallint NOT NULL,
	"period_month" smallint NOT NULL,
	"working_days" smallint NOT NULL,
	"present_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"absent_days" numeric(5, 1) DEFAULT '0' NOT NULL,
	"half_days" smallint DEFAULT 0 NOT NULL,
	"paid_leave_days" smallint DEFAULT 0 NOT NULL,
	"unpaid_leave_days" smallint DEFAULT 0 NOT NULL,
	"holiday_days" smallint DEFAULT 0 NOT NULL,
	"base_salary_minor" integer NOT NULL,
	"bonus_minor" integer DEFAULT 0 NOT NULL,
	"deduction_minor" integer DEFAULT 0 NOT NULL,
	"net_salary_minor" integer NOT NULL,
	"status" "payroll_status_enum" DEFAULT 'draft' NOT NULL,
	"calculated_by_user_id" uuid,
	"calculated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	"notes" varchar(300),
	CONSTRAINT "uq_payroll_member_period" UNIQUE("restaurant_id","member_id","period_year","period_month"),
	CONSTRAINT "chk_payroll_amounts" CHECK ("payroll_records"."period_month" BETWEEN 1 AND 12 AND "payroll_records"."working_days" > 0 AND "payroll_records"."base_salary_minor" >= 0 AND "payroll_records"."bonus_minor" >= 0 AND "payroll_records"."deduction_minor" >= 0 AND "payroll_records"."net_salary_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "staff_attendance" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"attendance_date" date NOT NULL,
	"status" "attendance_status_enum" NOT NULL,
	"check_in_time" varchar(16),
	"check_out_time" varchar(16),
	"notes" varchar(300),
	"recorded_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_staff_attendance_member_date" UNIQUE("restaurant_id","member_id","attendance_date")
);
--> statement-breakpoint
CREATE TABLE "staff_profiles" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"employee_code" varchar(32) NOT NULL,
	"designation" varchar(120) NOT NULL,
	"phone" varchar(32) NOT NULL,
	"joining_date" date NOT NULL,
	"monthly_salary_minor" integer DEFAULT 0 NOT NULL,
	"working_days_per_month" smallint DEFAULT 26 NOT NULL,
	"employment_status" varchar(32) DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_staff_profiles_member" UNIQUE("restaurant_id","member_id"),
	CONSTRAINT "uq_staff_profiles_code" UNIQUE("restaurant_id","employee_code"),
	CONSTRAINT "chk_staff_profiles_salary" CHECK ("staff_profiles"."monthly_salary_minor" >= 0 AND "staff_profiles"."working_days_per_month" BETWEEN 1 AND 31)
);
--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "order_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD COLUMN "status" "table_operational_status_enum" DEFAULT 'available' NOT NULL;--> statement-breakpoint
ALTER TABLE "dishes" ADD COLUMN "discounted_price_minor" integer;--> statement-breakpoint
ALTER TABLE "dishes" ADD COLUMN "cost_price_minor" integer;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "applicable_dish_ids" uuid[];--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "applicable_category_ids" uuid[];--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "table_session_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "table_session_id" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "payment_channel" varchar(32);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "receipt_number" varchar(40);--> statement-breakpoint
ALTER TABLE "restaurant_members" ADD CONSTRAINT "uq_restaurant_members_restaurant_id" UNIQUE("restaurant_id","id");--> statement-breakpoint
ALTER TABLE "table_sessions" ADD CONSTRAINT "table_sessions_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_sessions" ADD CONSTRAINT "table_sessions_guest_user_id_user_id_fk" FOREIGN KEY ("guest_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_sessions" ADD CONSTRAINT "fk_table_sessions_table" FOREIGN KEY ("restaurant_id","dining_table_id") REFERENCES "public"."dining_tables"("restaurant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "delivery_assignments_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "delivery_assignments_partner_user_id_user_id_fk" FOREIGN KEY ("partner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "delivery_assignments_assigned_by_user_id_user_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "fk_delivery_assignments_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_assignments" ADD CONSTRAINT "fk_delivery_assignments_partner" FOREIGN KEY ("restaurant_id","partner_member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_locations" ADD CONSTRAINT "delivery_locations_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_locations" ADD CONSTRAINT "fk_delivery_locations_assignment" FOREIGN KEY ("restaurant_id","assignment_id") REFERENCES "public"."delivery_assignments"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_locations" ADD CONSTRAINT "fk_delivery_locations_order" FOREIGN KEY ("restaurant_id","order_id") REFERENCES "public"."orders"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_locations" ADD CONSTRAINT "fk_delivery_locations_partner" FOREIGN KEY ("restaurant_id","partner_member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "leave_records_reviewed_by_user_id_user_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_records" ADD CONSTRAINT "fk_leave_records_member" FOREIGN KEY ("restaurant_id","member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_calculated_by_user_id_user_id_fk" FOREIGN KEY ("calculated_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "fk_payroll_records_member" FOREIGN KEY ("restaurant_id","member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "staff_attendance_recorded_by_user_id_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_attendance" ADD CONSTRAINT "fk_staff_attendance_member" FOREIGN KEY ("restaurant_id","member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "fk_staff_profiles_member" FOREIGN KEY ("restaurant_id","member_id") REFERENCES "public"."restaurant_members"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_table_sessions_active" ON "table_sessions" USING btree ("restaurant_id","dining_table_id","status");--> statement-breakpoint
CREATE INDEX "idx_delivery_assignments_partner" ON "delivery_assignments" USING btree ("restaurant_id","partner_member_id","status");--> statement-breakpoint
CREATE INDEX "idx_delivery_locations_order" ON "delivery_locations" USING btree ("restaurant_id","order_id","recorded_at");--> statement-breakpoint
CREATE INDEX "idx_holidays_lookup" ON "holidays" USING btree ("restaurant_id","holiday_date");--> statement-breakpoint
CREATE INDEX "idx_leave_records_member" ON "leave_records" USING btree ("restaurant_id","member_id","start_date");--> statement-breakpoint
CREATE INDEX "idx_payroll_period" ON "payroll_records" USING btree ("restaurant_id","period_year","period_month");--> statement-breakpoint
CREATE INDEX "idx_staff_attendance_date" ON "staff_attendance" USING btree ("restaurant_id","attendance_date");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_table_session" FOREIGN KEY ("restaurant_id","table_session_id") REFERENCES "public"."table_sessions"("restaurant_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "fk_payments_table_session" FOREIGN KEY ("restaurant_id","table_session_id") REFERENCES "public"."table_sessions"("restaurant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_orders_table_session" ON "orders" USING btree ("restaurant_id","table_session_id");--> statement-breakpoint
CREATE INDEX "idx_payments_session" ON "payments" USING btree ("restaurant_id","table_session_id");--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "chk_dishes_discounted_price" CHECK ("dishes"."discounted_price_minor" IS NULL OR ("dishes"."discounted_price_minor" >= 0 AND "dishes"."discounted_price_minor" <= "dishes"."price_minor"));--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "chk_dishes_cost_price" CHECK ("dishes"."cost_price_minor" IS NULL OR "dishes"."cost_price_minor" >= 0);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "chk_payments_target" CHECK ("payments"."order_id" IS NOT NULL OR "payments"."table_session_id" IS NOT NULL);