import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import {
  holidays,
  leaveRecords,
  restaurantMembers,
  staffAttendance,
  staffProfiles,
  user,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { ConflictError, NotFoundError } from "@/server/errors";

export type AttendanceStatus =
  | "present"
  | "absent"
  | "half_day"
  | "paid_leave"
  | "unpaid_leave"
  | "weekly_off"
  | "holiday";

export interface MonthlyAttendanceOverviewDTO {
  year: number;
  month: number;
  daysInMonth: number;
  holidays: Array<{
    id: string;
    date: string;
    name: string;
    isPaid: boolean;
  }>;
  leaves: Array<{
    id: string;
    memberId: string;
    staffName: string;
    startDate: string;
    endDate: string;
    isPaid: boolean;
    reason: string;
    status: string;
  }>;
  staffSummary: Array<{
    memberId: string;
    employeeCode: string;
    name: string;
    designation: string;
    role: string;
    workingDaysTarget: number;
    presentDays: number;
    absentDays: number;
    halfDays: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    holidayDays: number;
    weeklyOffDays: number;
    attendancePercentage: number;
    recordsByDate: Record<
      string,
      {
        status: AttendanceStatus;
        checkInTime: string | null;
        checkOutTime: string | null;
        notes: string | null;
      }
    >;
  }>;
}

function monthRangeDates(year: number, month: number) {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(year, month, 0).getDate();
  return {
    daysInMonth: lastDay,
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function getMonthlyAttendanceOverview(
  restaurantId: string,
  year: number,
  month: number,
  role: Role
): Promise<MonthlyAttendanceOverviewDTO> {
  requirePermission(role, "attendance:read");
  const { daysInMonth, startDate, endDate } = monthRangeDates(year, month);

  return withTenantTransaction(restaurantId, async (tx) => {
    const members = await tx
      .select({
        memberId: restaurantMembers.id,
        role: restaurantMembers.role,
        isActive: restaurantMembers.isActive,
        name: user.name,
      })
      .from(restaurantMembers)
      .innerJoin(user, eq(restaurantMembers.userId, user.id))
      .where(eq(restaurantMembers.restaurantId, restaurantId))
      .orderBy(asc(user.name));

    const profiles = await tx
      .select()
      .from(staffProfiles)
      .where(eq(staffProfiles.restaurantId, restaurantId));
    const profileMap = new Map(profiles.map((p) => [p.memberId, p]));

    const attendanceRows = await tx
      .select()
      .from(staffAttendance)
      .where(
        and(
          eq(staffAttendance.restaurantId, restaurantId),
          gte(staffAttendance.attendanceDate, startDate),
          lte(staffAttendance.attendanceDate, endDate)
        )
      );

    const holidayRows = await tx
      .select()
      .from(holidays)
      .where(
        and(
          eq(holidays.restaurantId, restaurantId),
          gte(holidays.holidayDate, startDate),
          lte(holidays.holidayDate, endDate)
        )
      )
      .orderBy(asc(holidays.holidayDate));

    const leaveRows = await tx
      .select()
      .from(leaveRecords)
      .where(eq(leaveRecords.restaurantId, restaurantId))
      .orderBy(desc(leaveRecords.startDate))
      .limit(50);

    const memberNameMap = new Map(members.map((m) => [m.memberId, m.name]));

    const recordsMapByMember = new Map<
      string,
      Record<
        string,
        {
          status: AttendanceStatus;
          checkInTime: string | null;
          checkOutTime: string | null;
          notes: string | null;
        }
      >
    >();

    for (const row of attendanceRows) {
      const mRec = recordsMapByMember.get(row.memberId) ?? {};
      mRec[row.attendanceDate] = {
        status: row.status as AttendanceStatus,
        checkInTime: row.checkInTime,
        checkOutTime: row.checkOutTime,
        notes: row.notes,
      };
      recordsMapByMember.set(row.memberId, mRec);
    }

    const staffSummary = members
      .filter((m) => m.isActive)
      .map((m) => {
        const prof = profileMap.get(m.memberId);
        const recMap = recordsMapByMember.get(m.memberId) ?? {};
        const entries = Object.values(recMap);
        const presentDays = entries.filter((e) => e.status === "present").length;
        const absentDays = entries.filter((e) => e.status === "absent").length;
        const halfDays = entries.filter((e) => e.status === "half_day").length;
        const paidLeaveDays = entries.filter((e) => e.status === "paid_leave").length;
        const unpaidLeaveDays = entries.filter((e) => e.status === "unpaid_leave").length;
        const holidayDays = Math.max(
          entries.filter((e) => e.status === "holiday").length,
          holidayRows.length
        );
        const weeklyOffDays = entries.filter((e) => e.status === "weekly_off").length;

        const targetWorking = prof?.workingDaysPerMonth ?? 26;
        const effectivePresent = presentDays + halfDays * 0.5 + paidLeaveDays + holidayDays;
        const totalMarkedWorking = presentDays + absentDays + halfDays + paidLeaveDays + unpaidLeaveDays;
        const pct =
          totalMarkedWorking > 0
            ? Math.min(100, Math.round((effectivePresent / Math.max(totalMarkedWorking, 1)) * 100))
            : 0;

        return {
          memberId: m.memberId,
          employeeCode: prof?.employeeCode ?? "EMP",
          name: m.name,
          designation: prof?.designation ?? m.role.replaceAll("_", " "),
          role: m.role,
          workingDaysTarget: targetWorking,
          presentDays,
          absentDays,
          halfDays,
          paidLeaveDays,
          unpaidLeaveDays,
          holidayDays,
          weeklyOffDays,
          attendancePercentage: pct,
          recordsByDate: recMap,
        };
      });

    return {
      year,
      month,
      daysInMonth,
      holidays: holidayRows.map((h) => ({
        id: h.id,
        date: h.holidayDate,
        name: h.name,
        isPaid: h.isPaid,
      })),
      leaves: leaveRows.map((l) => ({
        id: l.id,
        memberId: l.memberId,
        staffName: memberNameMap.get(l.memberId) ?? "Staff",
        startDate: l.startDate,
        endDate: l.endDate,
        isPaid: l.isPaid,
        reason: l.reason,
        status: l.status,
      })),
      staffSummary,
    };
  });
}

export const markAttendanceSchema = z.object({
  memberId: z.string().uuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum([
    "present",
    "absent",
    "half_day",
    "paid_leave",
    "unpaid_leave",
    "weekly_off",
    "holiday",
  ]),
  checkInTime: z.string().max(16).nullable().optional(),
  checkOutTime: z.string().max(16).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function markStaffAttendance(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "attendance:write");
  const input = markAttendanceSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const existing = await tx
      .select({ id: staffAttendance.id })
      .from(staffAttendance)
      .where(
        and(
          eq(staffAttendance.restaurantId, restaurantId),
          eq(staffAttendance.memberId, input.memberId),
          eq(staffAttendance.attendanceDate, input.attendanceDate)
        )
      )
      .limit(1);

    const now = new Date();
    const record = existing[0]
      ? (
          await tx
            .update(staffAttendance)
            .set({
              status: input.status,
              checkInTime: input.checkInTime ?? null,
              checkOutTime: input.checkOutTime ?? null,
              notes: input.notes ?? null,
              recordedByUserId: actor.userId,
              updatedAt: now,
            })
            .where(
              and(
                eq(staffAttendance.restaurantId, restaurantId),
                eq(staffAttendance.id, existing[0].id)
              )
            )
            .returning()
        )[0]
      : (
          await tx
            .insert(staffAttendance)
            .values({
              restaurantId,
              memberId: input.memberId,
              attendanceDate: input.attendanceDate,
              status: input.status,
              checkInTime: input.checkInTime ?? null,
              checkOutTime: input.checkOutTime ?? null,
              notes: input.notes ?? null,
              recordedByUserId: actor.userId,
            })
            .returning()
        )[0];

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "attendance.marked",
      resourceType: "staff_attendance",
      resourceId: record!.id,
      metadata: {
        memberId: input.memberId,
        date: input.attendanceDate,
        status: input.status,
      },
    });

    return record!;
  });
}

export const createHolidaySchema = z.object({
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().trim().min(2).max(160),
  isPaid: z.boolean().default(true),
});

export async function createRestaurantHoliday(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "holidays:manage");
  const input = createHolidaySchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const dup = await tx
      .select({ id: holidays.id })
      .from(holidays)
      .where(
        and(eq(holidays.restaurantId, restaurantId), eq(holidays.holidayDate, input.holidayDate))
      )
      .limit(1);
    if (dup[0]) {
      throw new ConflictError(`Holiday on ${input.holidayDate} already exists`);
    }

    const [created] = await tx
      .insert(holidays)
      .values({
        restaurantId,
        holidayDate: input.holidayDate,
        name: input.name,
        isPaid: input.isPaid,
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "holiday.created",
      resourceType: "holiday",
      resourceId: created!.id,
      metadata: input,
    });

    return created!;
  });
}

export async function deleteRestaurantHoliday(
  restaurantId: string,
  holidayId: string,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "holidays:manage");

  return withTenantTransaction(restaurantId, async (tx) => {
    const [deleted] = await tx
      .delete(holidays)
      .where(and(eq(holidays.restaurantId, restaurantId), eq(holidays.id, holidayId)))
      .returning();
    if (!deleted) throw new NotFoundError("Holiday not found");
    return deleted;
  });
}

export const leaveInputSchema = z.object({
  memberId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isPaid: z.boolean().default(true),
  reason: z.string().trim().min(2).max(300),
  status: z.enum(["pending", "approved", "rejected"]).default("approved"),
});

export async function createOrUpdateLeaveRecord(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "holidays:manage");
  const input = leaveInputSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [created] = await tx
      .insert(leaveRecords)
      .values({
        restaurantId,
        memberId: input.memberId,
        startDate: input.startDate,
        endDate: input.endDate,
        isPaid: input.isPaid,
        reason: input.reason,
        status: input.status,
        reviewedByUserId: actor.userId,
        reviewedAt: new Date(),
      })
      .returning();

    // Sync approved leave dates cleanly into staff_attendance
    if (input.status === "approved") {
      const cur = new Date(`${input.startDate}T00:00:00Z`);
      const end = new Date(`${input.endDate}T00:00:00Z`);
      while (cur <= end) {
        const ymd = cur.toISOString().slice(0, 10);
        await tx
          .insert(staffAttendance)
          .values({
            restaurantId,
            memberId: input.memberId,
            attendanceDate: ymd,
            status: input.isPaid ? "paid_leave" : "unpaid_leave",
            notes: `Leave: ${input.reason}`,
            recordedByUserId: actor.userId,
          })
          .onConflictDoUpdate({
            target: [
              staffAttendance.restaurantId,
              staffAttendance.memberId,
              staffAttendance.attendanceDate,
            ],
            set: {
              status: input.isPaid ? "paid_leave" : "unpaid_leave",
              notes: `Leave: ${input.reason}`,
              recordedByUserId: actor.userId,
              updatedAt: new Date(),
            },
          });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "leave.recorded",
      resourceType: "leave_record",
      resourceId: created!.id,
      metadata: input,
    });

    return created!;
  });
}
