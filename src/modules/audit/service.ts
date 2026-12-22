import type { TenantTransaction } from "@/db";
import { auditLogs } from "@/db/schema";

export interface AuditEntryInput {
  restaurantId: string | null;
  actorUserId: string | null;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(
  tx: TenantTransaction,
  entry: AuditEntryInput
): Promise<void> {
  await tx.insert(auditLogs).values({
    restaurantId: entry.restaurantId,
    actorUserId: entry.actorUserId,
    actorRole: entry.actorRole,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId ?? null,
    metadata: entry.metadata ?? null,
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
  });
}
