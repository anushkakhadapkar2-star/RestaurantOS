import type { Metadata } from "next";
import { headers } from "next/headers";
import { AdminAttendanceView } from "@/components/admin/admin-attendance-view";
import { getMonthlyAttendanceOverview } from "@/modules/attendance/service";
import { requireStaffSession } from "@/modules/auth/session";
import { hasPermission } from "@/modules/rbac/permissions";

export const metadata: Metadata = {
  title: "Attendance & Leaves — Admin",
};

export const dynamic = "force-dynamic";

export default async function AdminAttendancePage() {
  const hdrs = await headers();
  const staff = await requireStaffSession(undefined, hdrs);
  if (!hasPermission(staff.role, "attendance:read")) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-900">
        Access restricted: your role ({staff.role}) cannot access attendance records.
      </div>
    );
  }

  const now = new Date();
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: staff.tenant.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [yrStr, moStr] = ymd.split("-");
  const year = Number(yrStr);
  const month = Number(moStr);

  const overview = await getMonthlyAttendanceOverview(
    staff.tenant.restaurantId,
    year,
    month,
    staff.role
  );

  return (
    <AdminAttendanceView
      initialData={overview}
      defaultDateYmd={ymd}
      canWriteAttendance={hasPermission(staff.role, "attendance:write")}
      canManageHolidays={hasPermission(staff.role, "holidays:manage")}
    />
  );
}
