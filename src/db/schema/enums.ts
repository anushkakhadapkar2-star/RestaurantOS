import { pgEnum } from "drizzle-orm/pg-core";

export const platformRoleEnum = pgEnum("platform_role_enum", ["platform_admin"]);

export const staffRoleEnum = pgEnum("staff_role_enum", [
  "owner",
  "admin",
  "manager",
  "staff",
  "kitchen",
  "cashier",
  "delivery_partner",
]);

export const orderTypeEnum = pgEnum("order_type_enum", [
  "dine_in",
  "takeaway",
  "delivery",
]);

export const orderStatusEnum = pgEnum("order_status_enum", [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "served",
  "out_for_delivery",
  "completed",
  "cancelled",
]);

export const paymentStatusEnum = pgEnum("payment_status_enum", [
  "unpaid",
  "pending",
  "partially_paid",
  "paid",
  "failed",
  "refunded",
  "partially_refunded",
]);

export const paymentMethodEnum = pgEnum("payment_method_enum", [
  "pay_at_counter",
  "cash_on_delivery",
  "card_online",
  "cash",
  "upi",
]);

export const itemPrepStatusEnum = pgEnum("item_prep_status_enum", [
  "pending",
  "preparing",
  "ready",
]);

export const discountTypeEnum = pgEnum("discount_type_enum", [
  "percentage",
  "fixed_amount",
]);

export const inventoryReasonEnum = pgEnum("inventory_reason_enum", [
  "restock",
  "order_deduct",
  "order_restore",
  "manual_adjust",
  "waste",
]);

export const outboxStatusEnum = pgEnum("outbox_status_enum", [
  "pending",
  "processing",
  "published",
  "failed",
]);

export const notificationChannelEnum = pgEnum("notification_channel_enum", [
  "fcm",
  "socket",
  "console",
]);

export const notificationStatusEnum = pgEnum("notification_status_enum", [
  "queued",
  "sent",
  "failed",
  "skipped",
]);

export const deviceTypeEnum = pgEnum("device_type_enum", [
  "web_customer",
  "web_admin",
  "tablet_kds",
]);

export const webhookProcessingStatusEnum = pgEnum(
  "webhook_processing_status_enum",
  ["received", "processed", "ignored", "failed"]
);

export const refundStatusEnum = pgEnum("refund_status_enum", [
  "pending",
  "succeeded",
  "failed",
]);

export const tableSessionStatusEnum = pgEnum("table_session_status_enum", [
  "open",
  "bill_requested",
  "partially_paid",
  "completed",
  "cancelled",
]);

export const tableOperationalStatusEnum = pgEnum("table_operational_status_enum", [
  "available",
  "occupied",
  "order_placed",
  "bill_requested",
  "payment_pending",
  "partially_paid",
  "paid",
  "reserved",
]);

export const deliveryAssignmentStatusEnum = pgEnum("delivery_assignment_status_enum", [
  "assigned",
  "picked_up",
  "on_the_way",
  "arriving_soon",
  "delivered",
  "cancelled",
]);

export const attendanceStatusEnum = pgEnum("attendance_status_enum", [
  "present",
  "absent",
  "half_day",
  "paid_leave",
  "unpaid_leave",
  "weekly_off",
  "holiday",
]);

export const leaveStatusEnum = pgEnum("leave_status_enum", [
  "pending",
  "approved",
  "rejected",
]);

export const payrollStatusEnum = pgEnum("payroll_status_enum", [
  "draft",
  "finalized",
  "paid",
]);
