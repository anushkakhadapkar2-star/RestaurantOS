"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Boxes,
  CalendarCheck2,
  ClipboardList,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Navigation,
  PanelLeftClose,
  ReceiptIndianRupee,
  Search,
  Settings,
  Tag,
  Truck,
  UserCheck,
  Users,
  UtensilsCrossed,
  Utensils,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StaffRole } from "@/modules/auth/session";
import { hasPermission, type Permission } from "@/modules/rbac/permissions";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
  permission?: Permission;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, description: "Daily revenue, orders, and low stock", permission: "analytics:read" },
  { label: "Orders", href: "/orders", icon: ClipboardList, description: "Live order queue and status workflow", permission: "order:read_tenant_all" },
  { label: "POS Billing", href: "/pos", icon: CreditCard, description: "Table billing, split payments, and receipts", permission: "tables:pos_collect" },
  { label: "Tables & QR", href: "/tables", icon: Utensils, description: "Dining floor status and QR codes", permission: "tables:read" },
  { label: "Delivery", href: "/delivery", icon: Truck, description: "Courier assignment and delivery dispatch", permission: "order:fulfill_handoff" },
  { label: "Partner App", href: "/delivery-partner", icon: Navigation, description: "Assigned deliveries, COD, and GPS pings", permission: "delivery:partner_workspace" },
  { label: "Dishes", href: "/dishes", icon: UtensilsCrossed, description: "Menu catalog, categories, and pricing", permission: "menu:read_hidden" },
  { label: "Stock", href: "/stock", icon: Boxes, description: "Inventory levels and stock adjustments", permission: "inventory:read" },
  { label: "Coupons", href: "/coupons", icon: Tag, description: "Promo codes and discount rules", permission: "coupons:read_admin" },
  { label: "Staff", href: "/staff", icon: Users, description: "Team members, HR profiles, and roles", permission: "staff:read" },
  { label: "Attendance", href: "/attendance", icon: CalendarCheck2, description: "Monthly attendance, holidays, and leaves", permission: "attendance:read" },
  { label: "Payroll", href: "/payroll", icon: FileSpreadsheet, description: "Salary calculation and payout status", permission: "payroll:read" },
  { label: "Customers", href: "/customers", icon: UserCheck, description: "Customer directory and spend history", permission: "customers:read" },
  { label: "Reports", href: "/reports", icon: ReceiptIndianRupee, description: "Payment and settlement ledger", permission: "reports:financial" },
  { label: "Audit Logs", href: "/audit", icon: History, description: "Immutable operational audit trail", permission: "audit:read" },
  { label: "Settings", href: "/settings", icon: Settings, description: "Store profile, fees, and hours", permission: "settings:read" },
];

export interface AdminShellProps {
  restaurant: {
    name: string;
    city: string | null;
    currency: string;
    countryCode: string;
    isOpenNow: boolean;
    acceptingOrders: boolean;
  };
  user: {
    id: string;
    name: string;
    email: string;
    role: StaffRole;
  };
  customerUrl: string;
  children: React.ReactNode;
}

export function AdminShell({
  restaurant,
  user,
  customerUrl,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [cmdOpen, setCmdOpen] = React.useState(false);
  const [cmdQuery, setCmdQuery] = React.useState("");

  const visibleNavItems = React.useMemo(() => {
    if (user.role === "delivery_partner") {
      return ADMIN_NAV_ITEMS.filter((item) => item.href === "/delivery-partner");
    }
    return ADMIN_NAV_ITEMS.filter((item) => {
      if (item.href === "/delivery-partner" && user.role !== "owner" && user.role !== "admin") {
        return false;
      }
      return !item.permission || hasPermission(user.role, item.permission);
    });
  }, [user.role]);

  // Normalize pathname in case /admin prefix is present
  const normalizedPath =
    pathname === "/admin"
      ? "/"
      : pathname.startsWith("/admin/")
        ? pathname.slice("/admin".length)
        : pathname;

  const activeNav =
    visibleNavItems.find((item) =>
      item.href === "/"
        ? normalizedPath === "/"
        : normalizedPath === item.href || normalizedPath.startsWith(`${item.href}/`)
    ) ??
    visibleNavItems[0] ??
    ADMIN_NAV_ITEMS[0]!;

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredCmd = React.useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return visibleNavItems;
    return visibleNavItems.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
    );
  }, [cmdQuery, visibleNavItems]);

  const handleSignOut = async () => {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const renderNav = (isCollapsed: boolean, onSelect?: () => void) => (
    <nav aria-label="Admin Navigation" className="flex-1 overflow-y-auto px-2.5 py-4">
      <ul className="space-y-1">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? normalizedPath === "/"
              : normalizedPath === item.href ||
                normalizedPath.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                onClick={onSelect}
                title={isCollapsed ? item.label : undefined}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors",
                  isActive
                    ? "bg-[#d92323] text-white shadow-xs"
                    : "text-gray-300 hover:bg-white/10 hover:text-white",
                  isCollapsed && "justify-center px-2"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-white" : "text-gray-400"
                  )}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="flex min-h-dvh bg-[#f7f8f9] text-gray-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-xl focus:bg-[#d92323] focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-[#161618] text-white transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-60"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-3">
          <div className={cn("flex min-w-0 items-center gap-2.5", collapsed && "mx-auto")}>
            {collapsed ? (
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                aria-label="Open menu bar"
                title="Open menu bar"
                className="pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d92323] text-xs font-extrabold text-white hover:scale-105 cursor-pointer"
              >
                SG
              </button>
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d92323] text-xs font-extrabold text-white">
                SG
              </span>
            )}
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">
                  {restaurant.name}
                </p>
                <p className="truncate text-[11px] text-gray-400">
                  Admin Console
                </p>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="pressable rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {renderNav(collapsed)}

        <div className="border-t border-white/10 p-3 space-y-2">
          {collapsed ? (
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              aria-label="Sign out"
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <div className="rounded-xl bg-white/5 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{user.name}</p>
                  <p className="truncate text-[11px] capitalize text-gray-400">
                    {user.role.replaceAll("_", " ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign Out"
                  aria-label="Sign out"
                  className="pressable rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin mobile menu"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative flex h-full w-64 max-w-[82vw] flex-col overflow-y-auto overscroll-contain bg-[#161618] text-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <span className="text-sm font-bold">{restaurant.name} Admin</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close mobile menu"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {renderNav(false, () => setMobileOpen(false))}
            <div className="border-t border-white/10 p-3">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                <span>Sign Out ({user.name})</span>
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-gray-200 bg-white">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gray-200 text-gray-700 transition-colors hover:bg-gray-50 lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-extrabold text-gray-900">
                  {activeNav.label}
                </h1>
                <p className="hidden truncate text-[11px] text-gray-500 sm:block">
                  {activeNav.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="hidden h-9 items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 text-xs font-medium text-gray-500 hover:bg-white hover:text-gray-900 sm:inline-flex cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Quick Jump</span>
                <kbd className="rounded border border-gray-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-gray-400">
                  ⌘K
                </kbd>
              </button>

              {/* Required Top-Right "View Website" Button Opening http://localhost:3000 in New Tab */}
              <a
                href={customerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-900 shadow-2xs transition-colors hover:border-[#d92323] hover:text-[#d92323]"
              >
                <Globe className="h-3.5 w-3.5 text-[#d92323]" aria-hidden="true" />
                <span>View Website</span>
                <ExternalLink className="h-3 w-3 text-gray-400" aria-hidden="true" />
              </a>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px] animate-fade-in">{children}</div>
        </main>
      </div>

      {/* Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[14vh] backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Admin command palette"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="animate-modal-in w-full max-w-md overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-gray-100 px-3.5 py-3 focus-within:bg-gray-50/70 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#d92323]/25">
              <Search className="h-4 w-4 text-gray-400" aria-hidden="true" />
              <input
                autoFocus
                aria-label="Jump to admin section"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredCmd[0]) {
                    setCmdOpen(false);
                    router.push(filteredCmd[0].href);
                  }
                }}
                placeholder="Jump to admin section…"
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
            </div>
            <ul className="max-h-72 overflow-y-auto overscroll-contain p-1.5">
              {filteredCmd.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <button
                      type="button"
                      onClick={() => {
                        setCmdOpen(false);
                        router.push(item.href);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs hover:bg-gray-100 cursor-pointer"
                    >
                      <Icon className="h-4 w-4 text-gray-500" aria-hidden="true" />
                      <div>
                        <p className="font-bold text-gray-900">{item.label}</p>
                        <p className="text-[11px] text-gray-500">{item.description}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
