import { NextResponse } from "next/server";
import { withAdminSession } from "@/modules/auth/session";
import { createDiningTable, listTablesWithStatus } from "@/modules/tables/service";

export async function GET(req: Request) {
  return withAdminSession(req, "tables:read", "GET /api/v1/admin/tables", async (staff) => {
    const tables = await listTablesWithStatus(staff.tenant.restaurantId, true);
    return NextResponse.json({ tables });
  });
}

export async function POST(req: Request) {
  return withAdminSession(
    req,
    "tables:write_rotate_qr",
    "POST /api/v1/admin/tables",
    async (staff) => {
      const table = await createDiningTable(staff.tenant.restaurantId, await req.json(), {
        userId: staff.user.id,
        role: staff.role,
      });
      return NextResponse.json({ table }, { status: 201 });
    }
  );
}
