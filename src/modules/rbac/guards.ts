import { ConflictError, ForbiddenError } from "@/server/errors";

export type StaffRole =
  | "owner"
  | "admin"
  | "manager"
  | "staff"
  | "kitchen"
  | "cashier"
  | "delivery_partner";

export function isTopLevelAdminRole(role: StaffRole): boolean {
  return role === "owner" || role === "admin";
}

export function assertCanManageStaffTarget(
  actorRole: StaffRole,
  targetRole: StaffRole
): void {
  if (isTopLevelAdminRole(actorRole)) return;

  if (actorRole === "manager") {
    if (
      targetRole === "staff" ||
      targetRole === "kitchen" ||
      targetRole === "cashier" ||
      targetRole === "delivery_partner"
    ) {
      return;
    }
    throw new ForbiddenError(
      "Managers can only manage staff, kitchen, cashier, and delivery partner accounts"
    );
  }

  throw new ForbiddenError(`Role '${actorRole}' cannot manage staff`);
}

export function assertNotRemovingLastOwner(
  currentTargetRole: StaffRole,
  nextRole: StaffRole | null,
  nextIsActive: boolean,
  activeAdminCount: number
): void {
  const isCurrentlyAdmin = isTopLevelAdminRole(currentTargetRole);
  const keepsAdmin = nextRole !== null && isTopLevelAdminRole(nextRole) && nextIsActive;

  if (isCurrentlyAdmin && !keepsAdmin && activeAdminCount <= 1) {
    throw new ConflictError("Cannot demote or deactivate the last active restaurant owner/admin");
  }
}
