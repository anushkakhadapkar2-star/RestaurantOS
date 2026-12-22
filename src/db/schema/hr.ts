import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { attendanceStatusEnum, leaveStatusEnum, payrollStatusEnum } from "./enums";
import { restaurantMembers, restaurants } from "./tenancy";

export const staffProfiles = pgTable(
  "staff_profiles",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    employeeCode: varchar("employee_code", { length: 32 }).notNull(),
    designation: varchar("designation", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    joiningDate: date("joining_date").notNull(),
    monthlySalaryMinor: integer("monthly_salary_minor").default(0).notNull(),
    workingDaysPerMonth: smallint("working_days_per_month").default(26).notNull(),
    employmentStatus: varchar("employment_status", { length: 32 }).default("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_staff_profiles_member").on(t.restaurantId, t.memberId),
    unique("uq_staff_profiles_code").on(t.restaurantId, t.employeeCode),
    foreignKey({
      name: "fk_staff_profiles_member",
      columns: [t.restaurantId, t.memberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("cascade"),
    check(
      "chk_staff_profiles_salary",
      sql`${t.monthlySalaryMinor} >= 0 AND ${t.workingDaysPerMonth} BETWEEN 1 AND 31`
    ),
  ]
);

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    attendanceDate: date("attendance_date").notNull(),
    status: attendanceStatusEnum("status").notNull(),
    checkInTime: varchar("check_in_time", { length: 16 }),
    checkOutTime: varchar("check_out_time", { length: 16 }),
    notes: varchar("notes", { length: 300 }),
    recordedByUserId: uuid("recorded_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_staff_attendance_member_date").on(t.restaurantId, t.memberId, t.attendanceDate),
    foreignKey({
      name: "fk_staff_attendance_member",
      columns: [t.restaurantId, t.memberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("cascade"),
    index("idx_staff_attendance_date").on(t.restaurantId, t.attendanceDate),
  ]
);

export const holidays = pgTable(
  "holidays",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    holidayDate: date("holiday_date").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    isPaid: boolean("is_paid").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("uq_holidays_date").on(t.restaurantId, t.holidayDate),
    index("idx_holidays_lookup").on(t.restaurantId, t.holidayDate),
  ]
);

export const leaveRecords = pgTable(
  "leave_records",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    isPaid: boolean("is_paid").default(true).notNull(),
    reason: varchar("reason", { length: 300 }).notNull(),
    status: leaveStatusEnum("status").default("approved").notNull(),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: "fk_leave_records_member",
      columns: [t.restaurantId, t.memberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("cascade"),
    check("chk_leave_dates", sql`${t.endDate} >= ${t.startDate}`),
    index("idx_leave_records_member").on(t.restaurantId, t.memberId, t.startDate),
  ]
);

export const payrollRecords = pgTable(
  "payroll_records",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    memberId: uuid("member_id").notNull(),
    periodYear: smallint("period_year").notNull(),
    periodMonth: smallint("period_month").notNull(),
    workingDays: smallint("working_days").notNull(),
    presentDays: numeric("present_days", { precision: 5, scale: 1 }).default("0").notNull(),
    absentDays: numeric("absent_days", { precision: 5, scale: 1 }).default("0").notNull(),
    halfDays: smallint("half_days").default(0).notNull(),
    paidLeaveDays: smallint("paid_leave_days").default(0).notNull(),
    unpaidLeaveDays: smallint("unpaid_leave_days").default(0).notNull(),
    holidayDays: smallint("holiday_days").default(0).notNull(),
    baseSalaryMinor: integer("base_salary_minor").notNull(),
    bonusMinor: integer("bonus_minor").default(0).notNull(),
    deductionMinor: integer("deduction_minor").default(0).notNull(),
    netSalaryMinor: integer("net_salary_minor").notNull(),
    status: payrollStatusEnum("status").default("draft").notNull(),
    calculatedByUserId: uuid("calculated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).defaultNow().notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    notes: varchar("notes", { length: 300 }),
  },
  (t) => [
    unique("uq_payroll_member_period").on(t.restaurantId, t.memberId, t.periodYear, t.periodMonth),
    foreignKey({
      name: "fk_payroll_records_member",
      columns: [t.restaurantId, t.memberId],
      foreignColumns: [restaurantMembers.restaurantId, restaurantMembers.id],
    }).onDelete("cascade"),
    check(
      "chk_payroll_amounts",
      sql`${t.periodMonth} BETWEEN 1 AND 12 AND ${t.workingDays} > 0 AND ${t.baseSalaryMinor} >= 0 AND ${t.bonusMinor} >= 0 AND ${t.deductionMinor} >= 0 AND ${t.netSalaryMinor} >= 0`
    ),
    index("idx_payroll_period").on(t.restaurantId, t.periodYear, t.periodMonth),
  ]
);
