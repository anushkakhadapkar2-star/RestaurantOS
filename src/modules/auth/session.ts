import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { ZodError } from "zod";
import { withTenantTransaction } from "@/db";
import { restaurantMembers } from "@/db/schema";
import { getAppSurface } from "@/lib/surface";
import { requirePermission, type Permission, type Role } from "@/modules/rbac/permissions";
import { resolveTenantContext, type TenantContext } from "@/modules/tenancy/tenant-context";
import { getAuthForSurface } from "@/server/auth";
import { AppError, ForbiddenError, UnauthorizedError } from "@/server/errors";
import { logger } from "@/server/logger";

export type StaffRole =
  | "owner"
  | "admin"
  | "manager"
  | "staff"
  | "kitchen"
  | "cashier"
  | "delivery_partner";

export interface SessionActor {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

export interface AuthContext {
  tenant: TenantContext;
  user: SessionActor | null;
  staffMember: {
    id: string;
    role: StaffRole;
    isActive: boolean;
  } | null;
  effectiveRole: Role;
}

export interface StaffSessionContext {
  tenant: TenantContext;
  user: SessionActor;
  memberId: string;
  role: StaffRole;
}

function inferRequestedSurface(hdrs: Headers): "customer" | "admin" {
  const explicit = hdrs.get("x-app-surface");
  if (explicit === "admin") return "admin";
  if (explicit === "customer") return "customer";

  const surface = getAppSurface();
  if (surface === "admin") return "admin";
  if (surface === "customer") return "customer";

  // API process (:4000) inspects origin or session cookie prefixes to isolate surfaces safely
  const origin = hdrs.get("origin") || hdrs.get("referer") || "";
  if (origin.includes(":3001")) return "admin";
  const cookieHeader = hdrs.get("cookie") || "";
  if (cookieHeader.includes("ros_admin.session_token") && !origin.includes(":3000")) {
    return "admin";
  }
  return "customer";
}

export async function getAuthContext(
  reqHeaders?: Headers,
  forcedSurface?: "customer" | "admin"
): Promise<AuthContext> {
  const hdrs = reqHeaders ?? (await headers());
  const tenant = await resolveTenantContext({
    host: hdrs.get("host"),
  });

  const targetSurface = forcedSurface ?? inferRequestedSurface(hdrs);
  const surfaceAuth = getAuthForSurface(targetSurface);

  let sessionUser: SessionActor | null = null;
  try {
    const session = await surfaceAuth.api.getSession({ headers: hdrs });
    if (session?.user) {
      sessionUser = {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        phone: (session.user as { phone?: string | null }).phone ?? null,
      };
    }
  } catch {
    sessionUser = null;
  }

  if (!sessionUser) {
    return {
      tenant,
      user: null,
      staffMember: null,
      effectiveRole: "guest",
    };
  }

  const member = await withTenantTransaction(tenant.restaurantId, async (tx) => {
    const [row] = await tx
      .select({
        id: restaurantMembers.id,
        role: restaurantMembers.role,
        isActive: restaurantMembers.isActive,
      })
      .from(restaurantMembers)
      .where(
        and(
          eq(restaurantMembers.restaurantId, tenant.restaurantId),
          eq(restaurantMembers.userId, sessionUser!.id)
        )
      )
      .limit(1);
    return row ?? null;
  });

  if (member && member.isActive) {
    return {
      tenant,
      user: sessionUser,
      staffMember: member,
      effectiveRole: member.role,
    };
  }

  return {
    tenant,
    user: sessionUser,
    staffMember: member,
    effectiveRole: "customer",
  };
}

export async function requireStaffSession(
  permission?: Permission,
  reqHeaders?: Headers
): Promise<StaffSessionContext> {
  const ctx = await getAuthContext(reqHeaders, "admin");
  if (!ctx.user) {
    throw new UnauthorizedError("Authentication required for staff access");
  }
  if (!ctx.staffMember || !ctx.staffMember.isActive) {
    throw new ForbiddenError("Active restaurant staff membership required");
  }
  if (permission) {
    requirePermission(ctx.staffMember.role, permission);
  }
  return {
    tenant: ctx.tenant,
    user: ctx.user,
    memberId: ctx.staffMember.id,
    role: ctx.staffMember.role,
  };
}

export function errorPayload(err: unknown, context?: Record<string, unknown>) {
  if (err instanceof AppError) {
    return {
      status: err.statusCode,
      body: { error: err.message, code: err.code, details: err.details },
    };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: err.issues[0]?.message ?? "Invalid request payload",
        code: "VALIDATION_ERROR",
        details: err.flatten(),
      },
    };
  }
  logger.error({ err, ...context }, "Unhandled API error");
  return {
    status: 500,
    body: { error: "An unexpected server error occurred", code: "INTERNAL_ERROR" },
  };
}

export function apiErrorResponse(err: unknown, context?: Record<string, unknown>) {
  const payload = errorPayload(err, context);
  return NextResponse.json(payload.body, { status: payload.status });
}

export async function withAdminSession(
  req: Request,
  permission: Permission | undefined,
  route: string,
  handler: (staff: StaffSessionContext) => Promise<NextResponse>
): Promise<NextResponse> {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession(permission, req.headers);
    return await handler(staff);
  } catch (err) {
    return apiErrorResponse(err, { route });
  }
}
