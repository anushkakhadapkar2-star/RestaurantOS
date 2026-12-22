import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getAppSurface } from "@/lib/surface";
import { apiErrorResponse, requireStaffSession } from "@/modules/auth/session";
import { ValidationError } from "@/server/errors";

const MAX_BYTES = 5 * 1024 * 1024;
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export async function POST(req: Request) {
  if (getAppSurface() !== "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    await requireStaffSession("media:upload_delete", req.headers);
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new ValidationError("Image file is required under field 'file'");
    }
    const ext = EXT_BY_MIME[file.type.toLowerCase()];
    if (!ext) {
      throw new ValidationError("Only JPG, PNG, and WEBP images are allowed");
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw new ValidationError("Image file size must be between 1 byte and 5 MB");
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const filename = `dish_${crypto.randomUUID().replace(/-/g, "")}${ext}`;
    const dir = path.resolve(process.cwd(), "public", "uploads", "dishes");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), bytes);

    return NextResponse.json(
      { url: `/api/v1/media/dishes/${filename}`, filename },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err, { route: "POST /api/v1/admin/uploads" });
  }
}
