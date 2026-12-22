import { and, asc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import {
  holidays,
  payrollRecords,
  restaurantMembers,
  staffAttendance,
  staffProfiles,
  user,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { requirePermission, type Role } from "@/modules/rbac/permissions";
import { NotFoundError } from "@/server/errors";

export interface PayrollEntryDTO {
  id: string | null;
  memberId: string;
  employeeCode: string;
  name: string;
  designation: string;
  role: string;
  periodYear: number;
  periodMonth: number;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  holidayDays: number;
  baseSalaryMinor: number;
  bonusMinor: number;
  deductionMinor: number;
  netSalaryMinor: number;
  status: "draft" | "finalized" | "paid";
  calculatedAtIso: string | null;
  paidAtIso: string | null;
  notes: string | null;
}

export async function listOrPreviewPayroll(
  restaurantId: string,
  year: number,
  month: number,
  role: Role
): Promise<PayrollEntryDTO[]> {
  requirePermission(role, "payroll:read");

  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(year, month, 0).getDate();
  const startDate = `${year}-${mm}-01`;
  const endDate = `${year}-${mm}-${String(lastDay).padStart(2, "0")}`;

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

    const saved = await tx
      .select()
      .from(payrollRecords)
      .where(
        and(
          eq(payrollRecords.restaurantId, restaurantId),
          eq(payrollRecords.periodYear, year),
          eq(payrollRecords.periodMonth, month)
        )
      );
    const savedMap = new Map(saved.map((p) => [p.memberId, p]));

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

    const holidayCount = (
      await tx
        .select({ id: holidays.id })
        .from(holidays)
        .where(
          and(
            eq(holidays.restaurantId, restaurantId),
            gte(holidays.holidayDate, startDate),
            lte(holidays.holidayDate, endDate),
            eq(holidays.isPaid, true)
          )
        )
    ).length;

    return members
      .filter((m) => m.isActive)
      .map((m) => {
        const existing = savedMap.get(m.memberId);
        const prof = profileMap.get(m.memberId);
        if (existing) {
          return {
            id: existing.id,
            memberId: m.memberId,
            employeeCode: prof?.employeeCode ?? "EMP",
            name: m.name,
            designation: prof?.designation ?? m.role.replaceAll("_", " "),
            role: m.role,
            periodYear: year,
            periodMonth: month,
            workingDays: existing.workingDays,
            presentDays: Number(existing.presentDays),
            absentDays: Number(existing.absentDays),
            halfDays: existing.halfDays,
            paidLeaveDays: existing.paidLeaveDays,
            unpaidLeaveDays: existing.unpaidLeaveDays,
            holidayDays: existing.holidayDays,
            baseSalaryMinor: existing.baseSalaryMinor,
            bonusMinor: existing.bonusMinor,
            deductionMinor: existing.deductionMinor,
            netSalaryMinor: existing.netSalaryMinor,
            status: existing.status,
            calculatedAtIso: existing.calculatedAt.toISOString(),
            paidAtIso: existing.paidAt?.toISOString() ?? null,
            notes: existing.notes,
          };
        }

        const empAtt = attendanceRows.filter((a) => a.memberId === m.memberId);
        const presentDays = empAtt.filter((a) => a.status === "present").length;
        const absentDays = empAtt.filter((a) => a.status === "absent").length;
        const halfDays = empAtt.filter((a) => a.status === "half_day").length;
        const paidLeaveDays = empAtt.filter((a) => a.status === "paid_leave").length;
        const unpaidLeaveDays = empAtt.filter((a) => a.status === "unpaid_leave").length;
        const markedHolidayDays = empAtt.filter((a) => a.status === "holiday").length;
        const effectiveHolidays = Math.max(markedHolidayDays, holidayCount);

        const baseSalary = prof?.monthlySalaryMinor ?? 0;
        const workingDays = prof?.workingDaysPerMonth ?? 26;
        const perDayMinor = workingDays > 0 ? baseSalary / workingDays : 0;

        // Deduct unpaid absences & half-days accurately without assuming fixed attendance
        const unpaidEquivalent = absentDays + unpaidLeaveDays + halfDays * 0.5;
        const attendanceDeduction = Math.round(perDayMinor * unpaidEquivalent);
        const netSalaryMinor = Math.max(0, baseSalary - attendanceDeduction);

        return {
          id: null,
          memberId: m.memberId,
          employeeCode: prof?.employeeCode ?? "EMP",
          name: m.name,
          designation: prof?.designation ?? m.role.replaceAll("_", " "),
          role: m.role,
          periodYear: year,
          periodMonth: month,
          workingDays,
          presentDays,
          absentDays,
          halfDays,
          paidLeaveDays,
          unpaidLeaveDays,
          holidayDays: effectiveHolidays,
          baseSalaryMinor: baseSalary,
          bonusMinor: 0,
          deductionMinor: attendanceDeduction,
          netSalaryMinor,
          status: "draft",
          calculatedAtIso: null,
          paidAtIso: null,
          notes: "Preview calculation (not yet finalized)",
        };
      });
  });
}

export const calculatePayrollSchema = z.object({
  memberId: z.string().uuid(),
  periodYear: z.coerce.number().int().min(2024).max(2100),
  periodMonth: z.coerce.number().int().min(1).max(12),
  bonusMinor: z.coerce.number().int().min(0).max(50_000_000).default(0),
  extraDeductionMinor: z.coerce.number().int().min(0).max(50_000_000).default(0),
  status: z.enum(["draft", "finalized", "paid"]).default("finalized"),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function generatePayrollRecord(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: Role }
) {
  requirePermission(actor.role, "payroll:write");
  const input = calculatePayrollSchema.parse(rawInput);

  const previews = await listOrPreviewPayroll(
    restaurantId,
    input.periodYear,
    input.periodMonth,
    actor.role
  );
  const memberPreview = previews.find((p) => p.memberId === input.memberId);
  if (!memberPreview) {
    throw new NotFoundError("Staff member not found for payroll calculation");
  }

  return withTenantTransaction(restaurantId, async (tx) => {
    const prof = (
      await tx
        .select()
        .from(staffProfiles)
        .where(
          and(
            eq(staffProfiles.restaurantId, restaurantId),
            eq(staffProfiles.memberId, input.memberId)
          )
        )
        .limit(1)
    )[0];

    const baseSalary = prof?.monthlySalaryMinor ?? memberPreview.baseSalaryMinor;
    const workingDays = prof?.workingDaysPerMonth ?? memberPreview.workingDays;
    const perDayMinor = workingDays > 0 ? baseSalary / workingDays : 0;
    const unpaidEquivalent =
      memberPreview.absentDays + memberPreview.unpaidLeaveDays + memberPreview.halfDays * 0.5;
    const unpaidDeduction = Math.round(perDayMinor * unpaidEquivalent);
    const totalDeduction = unpaidDeduction + input.extraDeductionMinor;
    const netSalary = Math.max(0, baseSalary + input.bonusMinor - totalDeduction);

    const now = new Date();
    const [upserted] = await tx
      .insert(payrollRecords)
      .values({
        restaurantId,
        memberId: input.memberId,
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        workingDays,
        presentDays: memberPreview.presentDays.toFixed(1),
        absentDays: memberPreview.absentDays.toFixed(1),
        halfDays: memberPreview.halfDays,
        paidLeaveDays: memberPreview.paidLeaveDays,
        unpaidLeaveDays: memberPreview.unpaidLeaveDays,
        holidayDays: memberPreview.holidayDays,
        baseSalaryMinor: baseSalary,
        bonusMinor: input.bonusMinor,
        deductionMinor: totalDeduction,
        netSalaryMinor: netSalary,
        status: input.status,
        calculatedByUserId: actor.userId,
        calculatedAt: now,
        paidAt: input.status === "paid" ? now : null,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: [
          payrollRecords.restaurantId,
          payrollRecords.memberId,
          payrollRecords.periodYear,
          payrollRecords.periodMonth,
        ],
        set: {
          workingDays,
          presentDays: memberPreview.presentDays.toFixed(1),
          absentDays: memberPreview.absentDays.toFixed(1),
          halfDays: memberPreview.halfDays,
          paidLeaveDays: memberPreview.paidLeaveDays,
          unpaidLeaveDays: memberPreview.unpaidLeaveDays,
          holidayDays: memberPreview.holidayDays,
          baseSalaryMinor: baseSalary,
          bonusMinor: input.bonusMinor,
          deductionMinor: totalDeduction,
          netSalaryMinor: netSalary,
          status: input.status,
          calculatedByUserId: actor.userId,
          calculatedAt: now,
          paidAt: input.status === "paid" ? now : null,
          notes: input.notes ?? null,
        },
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "payroll.calculated",
      resourceType: "payroll_record",
      resourceId: upserted!.id,
      metadata: {
        memberId: input.memberId,
        year: input.periodYear,
        month: input.periodMonth,
        netSalaryMinor: netSalary,
        status: input.status,
      },
    });

    return upserted!;
  });
}
