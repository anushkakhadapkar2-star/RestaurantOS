import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getAppDb, withTenantTransaction } from "@/db";
import { restaurantMembers, staffProfiles, user } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import {
  assertCanManageStaffTarget,
  assertNotRemovingLastOwner,
  isTopLevelAdminRole,
  type StaffRole,
} from "@/modules/rbac/guards";
import { auth } from "@/server/auth";
import { ConflictError, NotFoundError } from "@/server/errors";

const STAFF_ROLES = [
  "owner",
  "admin",
  "manager",
  "staff",
  "kitchen",
  "cashier",
  "delivery_partner",
] as const;

export interface AdminStaffMemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  isActive: boolean;
  createdAtIso: string;
  hrProfile: {
    employeeCode: string;
    designation: string;
    joiningDate: string;
    monthlySalaryMinor: number;
    workingDaysPerMonth: number;
    employmentStatus: string;
  } | null;
}

export async function listAdminStaff(
  restaurantId: string,
  includeHr = true
): Promise<AdminStaffMemberDTO[]> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const rows = await tx
      .select({
        id: restaurantMembers.id,
        userId: restaurantMembers.userId,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: restaurantMembers.role,
        isActive: restaurantMembers.isActive,
        createdAt: restaurantMembers.createdAt,
      })
      .from(restaurantMembers)
      .innerJoin(user, eq(restaurantMembers.userId, user.id))
      .where(eq(restaurantMembers.restaurantId, restaurantId))
      .orderBy(asc(restaurantMembers.createdAt));

    const hrMap = new Map<string, typeof staffProfiles.$inferSelect>();
    if (includeHr) {
      const hrRows = await tx
        .select()
        .from(staffProfiles)
        .where(eq(staffProfiles.restaurantId, restaurantId));
      for (const h of hrRows) {
        hrMap.set(h.memberId, h);
      }
    }

    return rows.map((r) => {
      const hr = hrMap.get(r.id);
      return {
        id: r.id,
        userId: r.userId,
        name: r.name,
        email: r.email,
        phone: hr?.phone ?? r.phone,
        role: r.role as StaffRole,
        isActive: r.isActive,
        createdAtIso: r.createdAt.toISOString(),
        hrProfile:
          includeHr && hr
            ? {
                employeeCode: hr.employeeCode,
                designation: hr.designation,
                joiningDate: hr.joiningDate,
                monthlySalaryMinor: hr.monthlySalaryMinor,
                workingDaysPerMonth: hr.workingDaysPerMonth,
                employmentStatus: hr.employmentStatus,
              }
            : null,
      };
    });
  });
}

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255).transform((e) => e.toLowerCase()),
  phone: z.string().trim().min(7).max(32).optional(),
  password: z.string().min(8, "Initial password must be at least 8 characters").max(128),
  role: z.enum(STAFF_ROLES),
  employeeCode: z.string().trim().min(2).max(32).optional(),
  designation: z.string().trim().max(120).optional(),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  monthlySalaryMinor: z.coerce.number().int().min(0).max(100_000_000).optional(),
  workingDaysPerMonth: z.coerce.number().int().min(1).max(31).optional(),
});

export async function createAdminStaffMember(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: StaffRole }
): Promise<AdminStaffMemberDTO> {
  const input = createStaffSchema.parse(rawInput);
  assertCanManageStaffTarget(actor.role, input.role);

  const appDb = getAppDb();
  const existingUsers = await appDb
    .select({ id: user.id, name: user.name, email: user.email, phone: user.phone })
    .from(user)
    .where(eq(user.email, input.email))
    .limit(1);

  let targetUserId: string;
  let targetName = input.name;
  let targetPhone: string | null = input.phone ?? null;

  if (existingUsers[0]) {
    targetUserId = existingUsers[0].id;
    targetName = existingUsers[0].name;
    targetPhone = existingUsers[0].phone ?? targetPhone;
  } else {
    const res = await auth.api.signUpEmail({
      body: {
        name: input.name,
        email: input.email,
        password: input.password,
        phone: input.phone,
      },
    });
    targetUserId = res.user.id;
  }

  return withTenantTransaction(restaurantId, async (tx) => {
    const existingMember = await tx
      .select({ id: restaurantMembers.id })
      .from(restaurantMembers)
      .where(
        and(
          eq(restaurantMembers.restaurantId, restaurantId),
          eq(restaurantMembers.userId, targetUserId)
        )
      )
      .limit(1);

    if (existingMember[0]) {
      throw new ConflictError(`'${input.email}' is already a staff member of this restaurant`);
    }

    const [created] = await tx
      .insert(restaurantMembers)
      .values({
        restaurantId,
        userId: targetUserId,
        role: input.role,
        isActive: true,
        invitedBy: actor.userId,
      })
      .returning();

    const empCode =
      input.employeeCode || `EMP-${Date.now().toString().slice(-4)}`;
    const [hr] = await tx
      .insert(staffProfiles)
      .values({
        restaurantId,
        memberId: created!.id,
        employeeCode: empCode,
        designation: input.designation || input.role.replaceAll("_", " "),
        phone: targetPhone || "+919800000000",
        joiningDate: input.joiningDate || new Date().toISOString().slice(0, 10),
        monthlySalaryMinor: input.monthlySalaryMinor ?? 0,
        workingDaysPerMonth: input.workingDaysPerMonth ?? 26,
        employmentStatus: "active",
      })
      .returning();

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "staff.member_added",
      resourceType: "restaurant_member",
      resourceId: created!.id,
      metadata: { targetEmail: input.email, role: input.role, employeeCode: empCode },
    });

    return {
      id: created!.id,
      userId: targetUserId,
      name: targetName,
      email: input.email,
      phone: targetPhone,
      role: created!.role as StaffRole,
      isActive: created!.isActive,
      createdAtIso: created!.createdAt.toISOString(),
      hrProfile: hr
        ? {
            employeeCode: hr.employeeCode,
            designation: hr.designation,
            joiningDate: hr.joiningDate,
            monthlySalaryMinor: hr.monthlySalaryMinor,
            workingDaysPerMonth: hr.workingDaysPerMonth,
            employmentStatus: hr.employmentStatus,
          }
        : null,
    };
  });
}

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(32).nullable().optional(),
  role: z.enum(STAFF_ROLES).optional(),
  isActive: z.boolean().optional(),
  designation: z.string().trim().max(120).optional(),
  monthlySalaryMinor: z.coerce.number().int().min(0).max(100_000_000).optional(),
  workingDaysPerMonth: z.coerce.number().int().min(1).max(31).optional(),
  employmentStatus: z.enum(["active", "on_leave", "inactive", "terminated"]).optional(),
});

export async function updateAdminStaffMember(
  restaurantId: string,
  memberId: string,
  rawInput: unknown,
  actor: { userId: string; role: StaffRole }
): Promise<AdminStaffMemberDTO> {
  const input = updateStaffSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const [target] = await tx
      .select({
        id: restaurantMembers.id,
        userId: restaurantMembers.userId,
        role: restaurantMembers.role,
        isActive: restaurantMembers.isActive,
        createdAt: restaurantMembers.createdAt,
        name: user.name,
        email: user.email,
        phone: user.phone,
      })
      .from(restaurantMembers)
      .innerJoin(user, eq(restaurantMembers.userId, user.id))
      .where(
        and(
          eq(restaurantMembers.restaurantId, restaurantId),
          eq(restaurantMembers.id, memberId)
        )
      )
      .limit(1);

    if (!target) {
      throw new NotFoundError("Staff member not found");
    }

    assertCanManageStaffTarget(actor.role, target.role as StaffRole);
    if (input.role) {
      assertCanManageStaffTarget(actor.role, input.role);
    }

    const nextRole = input.role ?? (target.role as StaffRole);
    const nextIsActive = input.isActive ?? target.isActive;

    const allMembers = await tx
      .select({ role: restaurantMembers.role, isActive: restaurantMembers.isActive })
      .from(restaurantMembers)
      .where(eq(restaurantMembers.restaurantId, restaurantId));
    const activeAdmins = allMembers.filter(
      (m) => isTopLevelAdminRole(m.role as StaffRole) && m.isActive
    ).length;

    assertNotRemovingLastOwner(target.role as StaffRole, nextRole, nextIsActive, activeAdmins);

    const [updatedMember] = await tx
      .update(restaurantMembers)
      .set({
        role: nextRole,
        isActive: nextIsActive,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(restaurantMembers.restaurantId, restaurantId),
          eq(restaurantMembers.id, memberId)
        )
      )
      .returning();

    let nextName = target.name;
    let nextPhone = target.phone;
    if (input.name !== undefined || input.phone !== undefined) {
      const [updatedUser] = await tx
        .update(user)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          updatedAt: new Date(),
        })
        .where(eq(user.id, target.userId))
        .returning({ name: user.name, phone: user.phone });
      if (updatedUser) {
        nextName = updatedUser.name;
        nextPhone = updatedUser.phone;
      }
    }

    // Upsert/update HR profile
    const existingHr = await tx
      .select()
      .from(staffProfiles)
      .where(
        and(
          eq(staffProfiles.restaurantId, restaurantId),
          eq(staffProfiles.memberId, memberId)
        )
      )
      .limit(1);

    let hrRow = existingHr[0] ?? null;
    if (hrRow) {
      const [updatedHr] = await tx
        .update(staffProfiles)
        .set({
          ...(input.designation !== undefined ? { designation: input.designation } : {}),
          ...(input.monthlySalaryMinor !== undefined
            ? { monthlySalaryMinor: input.monthlySalaryMinor }
            : {}),
          ...(input.workingDaysPerMonth !== undefined
            ? { workingDaysPerMonth: input.workingDaysPerMonth }
            : {}),
          ...(input.employmentStatus !== undefined
            ? { employmentStatus: input.employmentStatus }
            : {}),
          ...(input.phone ? { phone: input.phone } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(staffProfiles.restaurantId, restaurantId),
            eq(staffProfiles.id, hrRow.id)
          )
        )
        .returning();
      hrRow = updatedHr!;
    } else if (
      input.designation !== undefined ||
      input.monthlySalaryMinor !== undefined ||
      input.workingDaysPerMonth !== undefined
    ) {
      const [createdHr] = await tx
        .insert(staffProfiles)
        .values({
          restaurantId,
          memberId,
          employeeCode: `EMP-${Date.now().toString().slice(-4)}`,
          designation: input.designation || nextRole.replaceAll("_", " "),
          phone: nextPhone || "+919800000000",
          joiningDate: new Date().toISOString().slice(0, 10),
          monthlySalaryMinor: input.monthlySalaryMinor ?? 0,
          workingDaysPerMonth: input.workingDaysPerMonth ?? 26,
          employmentStatus: input.employmentStatus ?? "active",
        })
        .returning();
      hrRow = createdHr!;
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "staff.member_updated",
      resourceType: "restaurant_member",
      resourceId: memberId,
      metadata: {
        previousRole: target.role,
        nextRole,
        isActive: nextIsActive,
      },
    });

    return {
      id: updatedMember!.id,
      userId: target.userId,
      name: nextName,
      email: target.email,
      phone: nextPhone,
      role: updatedMember!.role as StaffRole,
      isActive: updatedMember!.isActive,
      createdAtIso: updatedMember!.createdAt.toISOString(),
      hrProfile: hrRow
        ? {
            employeeCode: hrRow.employeeCode,
            designation: hrRow.designation,
            joiningDate: hrRow.joiningDate,
            monthlySalaryMinor: hrRow.monthlySalaryMinor,
            workingDaysPerMonth: hrRow.workingDaysPerMonth,
            employmentStatus: hrRow.employmentStatus,
          }
        : null,
    };
  });
}
