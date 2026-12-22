import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { getAdminOverviewAnalytics, type AnalyticsPeriod } from "@/modules/analytics/service";

export async function GET(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const staff = await requireStaffSession("analytics:read", req.headers);
    const url = new URL(req.url);
    const periodParam = url.searchParams.get("period");
    const allowed: AnalyticsPeriod[] = ["today", "yesterday", "7d", "30d", "year", "custom"];
    const period: AnalyticsPeriod =
      periodParam && allowed.includes(periodParam as AnalyticsPeriod)
        ? (periodParam as AnalyticsPeriod)
        : "today";
    const overview = await getAdminOverviewAnalytics(staff.tenant.restaurantId, period, {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });
    return NextResponse.json(overview);
  } catch (err) {
    return apiErrorResponse(err, { route: "GET /api/v1/admin/overview" });
  }
}
