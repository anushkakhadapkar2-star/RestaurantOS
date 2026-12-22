import { ForbiddenError } from "@/server/errors";

export type Role =
  | "platform_admin"
  | "owner"
  | "admin"
  | "manager"
  | "staff"
  | "kitchen"
  | "cashier"
  | "delivery_partner"
  | "customer"
  | "guest";

export type Permission =
  | "tenant:create_suspend"
  | "tenant:view_all"
  | "settings:read"
  | "settings:write_general"
  | "settings:write_hours"
  | "staff:read"
  | "staff:invite_manage"
  | "roles:manage"
  | "attendance:read"
  | "attendance:write"
  | "holidays:manage"
  | "payroll:read"
  | "payroll:write"
  | "menu:read_public"
  | "menu:read_hidden"
  | "menu:write"
  | "media:upload_delete"
  | "inventory:read"
  | "inventory:toggle_availability"
  | "inventory:adjust_stock"
  | "tables:read"
  | "tables:write_rotate_qr"
  | "tables:pos_collect"
  | "coupons:read_admin"
  | "coupons:write"
  | "cart:manage"
  | "order:place"
  | "order:read_tenant_all"
  | "order:read_own"
  | "order:accept_confirm"
  | "order:kitchen_prep"
  | "order:fulfill_handoff"
  | "order:cancel"
  | "delivery:partner_workspace"
  | "payment:collect_manual"
  | "payment:refund"
  | "reports:financial"
  | "customers:read"
  | "customers:write_notes_block"
  | "analytics:read"
  | "ai:search_storefront"
  | "ai:admin_copilot"
  | "audit:read"
  | "realtime:join_kitchen"
  | "realtime:join_admin"
  | "realtime:join_order";

const ADMIN_PERMISSIONS = new Set<Permission>([
  "settings:read",
  "settings:write_general",
  "settings:write_hours",
  "staff:read",
  "staff:invite_manage",
  "roles:manage",
  "attendance:read",
  "attendance:write",
  "holidays:manage",
  "payroll:read",
  "payroll:write",
  "menu:read_public",
  "menu:read_hidden",
  "menu:write",
  "media:upload_delete",
  "inventory:read",
  "inventory:toggle_availability",
  "inventory:adjust_stock",
  "tables:read",
  "tables:write_rotate_qr",
  "tables:pos_collect",
  "coupons:read_admin",
  "coupons:write",
  "cart:manage",
  "order:place",
  "order:read_tenant_all",
  "order:read_own",
  "order:accept_confirm",
  "order:kitchen_prep",
  "order:fulfill_handoff",
  "order:cancel",
  "delivery:partner_workspace",
  "payment:collect_manual",
  "payment:refund",
  "reports:financial",
  "customers:read",
  "customers:write_notes_block",
  "analytics:read",
  "ai:search_storefront",
  "ai:admin_copilot",
  "audit:read",
  "realtime:join_kitchen",
  "realtime:join_admin",
  "realtime:join_order",
]);

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  platform_admin: new Set<Permission>([
    "tenant:create_suspend",
    "tenant:view_all",
    "settings:read",
    "staff:read",
    "staff:invite_manage",
    "menu:read_public",
    "order:read_tenant_all",
    "analytics:read",
    "ai:search_storefront",
    "audit:read",
  ]),
  owner: ADMIN_PERMISSIONS,
  admin: ADMIN_PERMISSIONS,
  manager: new Set<Permission>([
    "settings:read",
    "settings:write_hours",
    "staff:read",
    "staff:invite_manage",
    "attendance:read",
    "attendance:write",
    "holidays:manage",
    "payroll:read",
    "payroll:write",
    "menu:read_public",
    "menu:read_hidden",
    "menu:write",
    "media:upload_delete",
    "inventory:read",
    "inventory:toggle_availability",
    "inventory:adjust_stock",
    "tables:read",
    "tables:write_rotate_qr",
    "tables:pos_collect",
    "coupons:read_admin",
    "coupons:write",
    "cart:manage",
    "order:place",
    "order:read_tenant_all",
    "order:read_own",
    "order:accept_confirm",
    "order:kitchen_prep",
    "order:fulfill_handoff",
    "order:cancel",
    "payment:collect_manual",
    "payment:refund",
    "reports:financial",
    "customers:read",
    "customers:write_notes_block",
    "analytics:read",
    "ai:search_storefront",
    "ai:admin_copilot",
    "realtime:join_kitchen",
    "realtime:join_admin",
    "realtime:join_order",
  ]),
  staff: new Set<Permission>([
    "settings:read",
    "menu:read_public",
    "menu:read_hidden",
    "menu:write",
    "media:upload_delete",
    "inventory:read",
    "inventory:toggle_availability",
    "inventory:adjust_stock",
    "tables:read",
    "tables:pos_collect",
    "coupons:read_admin",
    "coupons:write",
    "cart:manage",
    "order:place",
    "order:read_tenant_all",
    "order:read_own",
    "order:accept_confirm",
    "order:kitchen_prep",
    "order:fulfill_handoff",
    "order:cancel",
    "payment:collect_manual",
    "customers:read",
    "analytics:read",
    "ai:search_storefront",
    "realtime:join_kitchen",
    "realtime:join_admin",
    "realtime:join_order",
  ]),
  kitchen: new Set<Permission>([
    "menu:read_public",
    "menu:read_hidden",
    "inventory:read",
    "inventory:toggle_availability",
    "tables:read",
    "order:read_tenant_all",
    "order:accept_confirm",
    "order:kitchen_prep",
    "ai:search_storefront",
    "realtime:join_kitchen",
    "realtime:join_order",
  ]),
  cashier: new Set<Permission>([
    "settings:read",
    "menu:read_public",
    "menu:read_hidden",
    "inventory:read",
    "inventory:toggle_availability",
    "tables:read",
    "tables:pos_collect",
    "coupons:read_admin",
    "cart:manage",
    "order:place",
    "order:read_tenant_all",
    "order:read_own",
    "order:accept_confirm",
    "order:fulfill_handoff",
    "order:cancel",
    "payment:collect_manual",
    "customers:read",
    "analytics:read",
    "ai:search_storefront",
    "realtime:join_kitchen",
    "realtime:join_admin",
    "realtime:join_order",
  ]),
  delivery_partner: new Set<Permission>([
    "delivery:partner_workspace",
    "order:read_own",
    "realtime:join_order",
  ]),
  customer: new Set<Permission>([
    "settings:read",
    "menu:read_public",
    "tables:read",
    "coupons:read_admin",
    "cart:manage",
    "order:place",
    "order:read_own",
    "order:cancel",
    "customers:read",
    "customers:write_notes_block",
    "ai:search_storefront",
    "realtime:join_order",
  ]),
  guest: new Set<Permission>([
    "settings:read",
    "menu:read_public",
    "tables:read",
    "coupons:read_admin",
    "cart:manage",
    "order:place",
    "order:read_own",
    "ai:search_storefront",
    "realtime:join_order",
  ]),
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function requirePermission(role: Role, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new ForbiddenError(`Role '${role}' lacks permission '${permission}'`);
  }
}

export function isAdminOrManagerRole(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "manager" || role === "platform_admin";
}
