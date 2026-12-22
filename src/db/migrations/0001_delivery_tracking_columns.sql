ALTER TABLE "orders" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "assigned_staff_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "assigned_staff_name_snapshot" varchar(120);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_status" varchar(40);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_assigned_staff_id_restaurant_members_id_fk" FOREIGN KEY ("assigned_staff_id") REFERENCES "public"."restaurant_members"("id") ON DELETE set null ON UPDATE no action;