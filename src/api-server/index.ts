import "dotenv/config";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import express, { type Request as ExRequest, type Response as ExResponse } from "express";
import cors from "cors";
import { Server as SocketIOServer } from "socket.io";
import { toNodeHandler } from "better-auth/node";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getAppDb } from "@/db";
import { orderStatusEvents, restaurantMembers, staffProfiles } from "@/db/schema";
import { getAllowedOrigins, getApiAppUrl } from "@/lib/surface";
import {
  addCustomerAddress,
  deleteCustomerAddress,
  getCustomerAccount,
  updateCustomerProfile,
} from "@/modules/account/service";
import { getAdminOverviewAnalytics, listAdminAuditLogs, listAdminCustomers, type AnalyticsPeriod } from "@/modules/analytics/service";
import {
  createOrUpdateLeaveRecord,
  createRestaurantHoliday,
  deleteRestaurantHoliday,
  getMonthlyAttendanceOverview,
  markStaffAttendance,
} from "@/modules/attendance/service";
import { errorPayload, getAuthContext, requireStaffSession } from "@/modules/auth/session";
import {
  createAdminCategory,
  createAdminDish,
  deleteAdminCategory,
  deleteAdminDish,
  getPublicDishBySlug,
  getPublicStorefrontData,
  listAdminCategories,
  updateAdminCategory,
  updateAdminDish,
} from "@/modules/catalog/service";
import {
  createAdminCoupon,
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
  validateCouponPublic,
} from "@/modules/coupons/service";
import {
  listPartnerAssignedDeliveries,
  recordPartnerLocationPing,
  updatePartnerDeliveryProgress,
} from "@/modules/delivery/service";
import { adjustDishStock, listInventorySnapshot } from "@/modules/inventory/service";
import {
  cancelOrderByCustomer,
  getOrderTrackingDetail,
  listAdminOrders,
  listCustomerOrders,
  markOrderPaidManually,
  placeOrder,
  transitionAdminOrderStatus,
  updateAdminOrderDelivery,
} from "@/modules/orders/service";
import {
  createRazorpayOrderForCustomerOrder,
  getAdminPaymentGatewayConfig,
  listAdminPaymentReports,
  listCustomerPaymentHistory,
  upsertAdminRazorpayConfig,
  verifyRazorpayCustomerPayment,
} from "@/modules/payments/service";
import { processPaymentWebhook } from "@/modules/payments/webhooks/processor";
import { generatePayrollRecord, listOrPreviewPayroll } from "@/modules/payroll/service";
import { collectPosPayment, getPosSessionBill, listPosTablesSummary } from "@/modules/pos/service";
import { hasPermission } from "@/modules/rbac/permissions";
import {
  registerSocketServer,
  verifyRealtimeSignature,
  type RealtimeDispatchPayload,
} from "@/modules/realtime/emitter";
import { getAdminSettingsData, updateAdminSettings } from "@/modules/settings/service";
import { createAdminStaffMember, listAdminStaff, updateAdminStaffMember } from "@/modules/staff/service";
import {
  acknowledgeThankYouPopup,
  createDiningTable,
  listTablesWithStatus,
  requestFinalBillForTable,
  updateDiningTable,
  validateTableForDineIn,
} from "@/modules/tables/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";
import { adminAuth, customerAuth } from "@/server/auth";
import { getEnv } from "@/server/env";
import { ForbiddenError, UnauthorizedError, ValidationError } from "@/server/errors";
import { logger } from "@/server/logger";

function toHeaders(req: ExRequest): Headers {
  const hdrs = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (Array.isArray(val)) {
      hdrs.set(key, val.join(", "));
    } else if (typeof val === "string") {
      hdrs.set(key, val);
    }
  }
  return hdrs;
}

function sendError(res: ExResponse, err: unknown, route: string) {
  const { status, body } = errorPayload(err, { route });
  res.status(status).json(body);
}

const env = getEnv();
const PORT = env.API_PORT || Number(process.env.PORT || 4000);
const ALLOWED_ORIGINS = new Set(getAllowedOrigins());

const app = express();
app.disable("x-powered-by");

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, "");
      if (ALLOWED_ORIGINS.has(clean)) return callback(null, true);
      return callback(new ForbiddenError(`Origin '${origin}' not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Idempotency-Key",
      "X-Tracking-Token",
      "X-App-Surface",
    ],
  })
);

// Preserve exact wire bytes for payment webhook HMAC verification before JSON parser
app.use(
  "/api/v1/webhooks/payments",
  express.raw({ type: "application/json", limit: "1mb" })
);

app.use(express.json({ limit: "2mb" }));

// Better Auth surface-scoped mounting
const customerAuthHandler = toNodeHandler(customerAuth);
const adminAuthHandler = toNodeHandler(adminAuth);
app.all("/api/auth/*splat", (req, res) => {
  const origin = req.headers.origin || req.headers.referer || "";
  const explicitSurface = req.headers["x-app-surface"];
  const isAdmin =
    explicitSurface === "admin" ||
    origin.includes(":3001") ||
    (req.headers.cookie || "").includes("ros_admin.session_token");
  return isAdmin ? adminAuthHandler(req, res) : customerAuthHandler(req, res);
});

// Internal signed bridge from Next.js SSR / Route Handlers to Socket.IO
app.post("/internal/realtime/emit", (req, res) => {
  try {
    const raw = JSON.stringify(req.body);
    const sig = req.header("x-ros-realtime-sig");
    if (!verifyRealtimeSignature(raw, sig, env.BETTER_AUTH_SECRET)) {
      res.status(401).json({ error: "Invalid realtime bridge signature" });
      return;
    }
    const payload = req.body as RealtimeDispatchPayload;
    for (const room of payload.rooms ?? []) {
      io.to(room).emit(payload.event, payload.data);
    }
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, "POST /internal/realtime/emit");
  }
});

// Health Probes
app.get("/api/health/live", (_req, res) => {
  res.json({ status: "ok", service: "api", port: PORT, ts: new Date().toISOString() });
});

app.get("/api/health/ready", async (_req, res) => {
  try {
    const db = getAppDb();
    await db.execute(sql`SELECT 1`);
    const tenant = await resolveTenantContext();
    res.json({
      status: "ready",
      service: "api",
      port: PORT,
      postgres: "ok",
      defaultTenantSlug: tenant.slug,
      currency: tenant.currency,
      timezone: tenant.timezone,
    });
  } catch (err) {
    logger.error({ err }, "API readiness failed");
    res.status(503).json({ status: "not_ready", postgres: "error" });
  }
});

// Media Serving
app.get("/api/v1/media/dishes/:filename", async (req, res) => {
  try {
    const safeName = path.basename(req.params.filename);
    const filePath = path.resolve(process.cwd(), "public/uploads/dishes", safeName);
    const data = await fs.readFile(filePath);
    const ext = path.extname(safeName).toLowerCase();
    const mime =
      ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", mime);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(data);
  } catch {
    res.status(404).json({ error: "Image not found" });
  }
});

// Public Storefront, Menu, Tables, Coupons, Orders
app.get("/api/v1/storefront", async (req, res) => {
  try {
    const storefront = await getPublicStorefrontData(req.headers.host);
    res.json(storefront);
  } catch (err) {
    sendError(res, err, "GET /api/v1/storefront");
  }
});

app.get("/api/v1/dishes/:slug", async (req, res) => {
  try {
    const data = await getPublicDishBySlug(req.params.slug, req.headers.host);
    res.json(data);
  } catch (err) {
    sendError(res, err, "GET /api/v1/dishes/:slug");
  }
});

app.post("/api/v1/coupons/validate", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    const body = z
      .object({
        code: z.string().min(1),
        subtotalMinor: z.coerce.number().int().min(0),
        customerEmail: z.string().optional(),
        items: z
          .array(
            z.object({
              dishId: z.string().uuid(),
              categoryId: z.string().uuid().optional().nullable(),
              lineTotalMinor: z.coerce.number().int().min(0),
            })
          )
          .optional(),
      })
      .parse(req.body);
    const result = await validateCouponPublic(ctx.tenant.restaurantId, {
      ...body,
      userId: ctx.user?.id ?? null,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err, "POST /api/v1/coupons/validate");
  }
});

// Dine-In Table Discovery & Session Operations
app.post("/api/v1/tables/validate", async (req, res) => {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.host });
    const result = await validateTableForDineIn(tenant.restaurantId, req.body);
    res.json(result);
  } catch (err) {
    sendError(res, err, "POST /api/v1/tables/validate");
  }
});

app.post("/api/v1/tables/request-bill", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    const session = await requestFinalBillForTable(ctx.tenant.restaurantId, req.body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
    });
    res.json({ session });
  } catch (err) {
    sendError(res, err, "POST /api/v1/tables/request-bill");
  }
});

app.post("/api/v1/tables/thank-you-ack", async (req, res) => {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.host });
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.body);
    const session = await acknowledgeThankYouPopup(tenant.restaurantId, sessionId);
    res.json({ session });
  } catch (err) {
    sendError(res, err, "POST /api/v1/tables/thank-you-ack");
  }
});

app.get("/api/v1/orders", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req));
    const orderNumber = typeof req.query.orderNumber === "string" ? req.query.orderNumber : null;
    const phone = typeof req.query.phone === "string" ? req.query.phone : null;
    const token =
      typeof req.query.token === "string"
        ? req.query.token
        : req.header("x-tracking-token") ?? null;

    if (orderNumber) {
      const order = await getOrderTrackingDetail(
        ctx.tenant.restaurantId,
        orderNumber,
        { userId: ctx.user?.id ?? null, isStaff: Boolean(ctx.staffMember?.isActive) },
        { trackingToken: token, phone }
      );
      res.json({ orders: [order] });
      return;
    }

    if (!ctx.user) {
      throw new UnauthorizedError("Sign in to view order history");
    }
    const orders = await listCustomerOrders(ctx.tenant.restaurantId, ctx.user.id);
    res.json({ orders });
  } catch (err) {
    sendError(res, err, "GET /api/v1/orders");
  }
});

app.post("/api/v1/orders", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    const result = await placeOrder(ctx.tenant.restaurantId, req.body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
      headerIdempotencyKey: req.header("idempotency-key"),
    });
    res.status(result.idempotentReplay ? 200 : 201).json(result);
  } catch (err) {
    sendError(res, err, "POST /api/v1/orders");
  }
});

app.get("/api/v1/orders/:orderNumber", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req));
    const order = await getOrderTrackingDetail(
      ctx.tenant.restaurantId,
      req.params.orderNumber,
      { userId: ctx.user?.id ?? null, isStaff: Boolean(ctx.staffMember?.isActive) },
      {
        trackingToken:
          typeof req.query.token === "string"
            ? req.query.token
            : req.header("x-tracking-token") ?? null,
        phone: typeof req.query.phone === "string" ? req.query.phone : null,
      }
    );
    res.json({ order });
  } catch (err) {
    sendError(res, err, "GET /api/v1/orders/:orderNumber");
  }
});

app.post("/api/v1/orders/:orderNumber/cancel", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req));
    const body = req.body ?? {};
    const order = await cancelOrderByCustomer(
      ctx.tenant.restaurantId,
      req.params.orderNumber,
      typeof body.reason === "string" ? body.reason : undefined,
      { userId: ctx.user?.id ?? null, role: ctx.effectiveRole },
      { trackingToken: body.trackingToken, phone: body.phone }
    );
    res.json({ order });
  } catch (err) {
    sendError(res, err, "POST /api/v1/orders/:orderNumber/cancel");
  }
});

// Razorpay Online Checkout + Payment History
app.post("/api/v1/payments/razorpay/order", async (req, res) => {
  try {
    const tenant = await resolveTenantContext({ host: req.headers.host });
    const { orderNumber } = z.object({ orderNumber: z.string().min(2) }).parse(req.body);
    const result = await createRazorpayOrderForCustomerOrder(tenant.restaurantId, orderNumber);
    res.json(result);
  } catch (err) {
    sendError(res, err, "POST /api/v1/payments/razorpay/order");
  }
});

app.post("/api/v1/payments/razorpay/verify", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    const order = await verifyRazorpayCustomerPayment(ctx.tenant.restaurantId, req.body, {
      userId: ctx.user?.id ?? null,
      role: ctx.effectiveRole,
    });
    res.json({ order, verified: true });
  } catch (err) {
    sendError(res, err, "POST /api/v1/payments/razorpay/verify");
  }
});

app.post("/api/v1/webhooks/payments/:provider/:restaurantId", async (req, res) => {
  try {
    const { provider, restaurantId } = req.params;
    if (provider !== "stripe" && provider !== "razorpay") {
      throw new ValidationError("Unsupported payment provider");
    }
    const rawBytes = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body));
    const result = await processPaymentWebhook({
      provider,
      restaurantId,
      rawBytes,
      headers: req.headers as Record<string, string | undefined>,
      masterEncryptionKey:
        process.env.PAYMENT_CREDENTIALS_ENCRYPTION_KEY || env.BETTER_AUTH_SECRET,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err, "POST /api/v1/webhooks/payments");
  }
});

// Customer Account & Address / Payment History
app.get("/api/v1/account", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const account = await getCustomerAccount(ctx.tenant.restaurantId, ctx.user.id);
    res.json({ account });
  } catch (err) {
    sendError(res, err, "GET /api/v1/account");
  }
});

app.patch("/api/v1/account", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const account = await updateCustomerProfile(ctx.tenant.restaurantId, ctx.user.id, req.body);
    res.json({ account });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/account");
  }
});

app.post("/api/v1/account/addresses", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const address = await addCustomerAddress(ctx.tenant.restaurantId, ctx.user.id, req.body);
    res.status(201).json({ address });
  } catch (err) {
    sendError(res, err, "POST /api/v1/account/addresses");
  }
});

app.delete("/api/v1/account/addresses", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const addressId = typeof req.query.id === "string" ? req.query.id : "";
    await deleteCustomerAddress(ctx.tenant.restaurantId, ctx.user.id, addressId);
    res.json({ ok: true });
  } catch (err) {
    sendError(res, err, "DELETE /api/v1/account/addresses");
  }
});

app.get("/api/v1/account/payments", async (req, res) => {
  try {
    const ctx = await getAuthContext(toHeaders(req), "customer");
    if (!ctx.user) throw new UnauthorizedError("Please sign in");
    const paymentsList = await listCustomerPaymentHistory(ctx.tenant.restaurantId, ctx.user.id);
    res.json({ payments: paymentsList });
  } catch (err) {
    sendError(res, err, "GET /api/v1/account/payments");
  }
});

// Admin & Staff Protected Routes
app.get("/api/v1/admin/session", async (req, res) => {
  try {
    const staff = await requireStaffSession(undefined, toHeaders(req));
    res.json({
      user: staff.user,
      memberId: staff.memberId,
      role: staff.role,
      tenant: staff.tenant,
    });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/session");
  }
});

app.get("/api/v1/admin/overview", async (req, res) => {
  try {
    const staff = await requireStaffSession("analytics:read", toHeaders(req));
    const p = typeof req.query.period === "string" ? req.query.period : "today";
    const allowed: AnalyticsPeriod[] = ["today", "yesterday", "7d", "30d", "year", "custom"];
    const period: AnalyticsPeriod = allowed.includes(p as AnalyticsPeriod)
      ? (p as AnalyticsPeriod)
      : "today";
    const overview = await getAdminOverviewAnalytics(staff.tenant.restaurantId, period, {
      from: typeof req.query.from === "string" ? req.query.from : null,
      to: typeof req.query.to === "string" ? req.query.to : null,
    });
    res.json(overview);
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/overview");
  }
});

app.get("/api/v1/admin/categories", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:read_hidden", toHeaders(req));
    const categories = await listAdminCategories(staff.tenant.restaurantId);
    res.json({ categories });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/categories");
  }
});

app.post("/api/v1/admin/categories", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const category = await createAdminCategory(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ category });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/categories");
  }
});

app.patch("/api/v1/admin/categories/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const category = await updateAdminCategory(
      staff.tenant.restaurantId,
      req.params.id,
      req.body,
      { userId: staff.user.id, role: staff.role }
    );
    res.json({ category });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/categories/:id");
  }
});

app.delete("/api/v1/admin/categories/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const categoryId = z.string().uuid().parse(req.params.id);
    const rawReassign =
      typeof req.query.reassignToCategoryId === "string"
        ? req.query.reassignToCategoryId
        : null;
    const reassignToCategoryId = rawReassign ? z.string().uuid().parse(rawReassign) : null;

    const category = await deleteAdminCategory(
      staff.tenant.restaurantId,
      categoryId,
      { userId: staff.user.id, role: staff.role },
      { reassignToCategoryId }
    );
    res.json({ category });
  } catch (err) {
    sendError(res, err, "DELETE /api/v1/admin/categories/:id");
  }
});

app.get("/api/v1/admin/dishes", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:read_hidden", toHeaders(req));
    const storefront = await getPublicStorefrontData(req.headers.host, true);
    void staff;
    res.json({ categories: storefront.categories, dishes: storefront.dishes });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/dishes");
  }
});

app.post("/api/v1/admin/dishes", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const dish = await createAdminDish(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ dish });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/dishes");
  }
});

app.patch("/api/v1/admin/dishes/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const dish = await updateAdminDish(staff.tenant.restaurantId, req.params.id, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ dish });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/dishes/:id");
  }
});

app.delete("/api/v1/admin/dishes/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("menu:write", toHeaders(req));
    const dish = await deleteAdminDish(staff.tenant.restaurantId, req.params.id, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ dish });
  } catch (err) {
    sendError(res, err, "DELETE /api/v1/admin/dishes/:id");
  }
});

app.get("/api/v1/admin/inventory", async (req, res) => {
  try {
    const staff = await requireStaffSession("inventory:read", toHeaders(req));
    const snap = await listInventorySnapshot(staff.tenant.restaurantId);
    res.json(snap);
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/inventory");
  }
});

app.patch("/api/v1/admin/inventory", async (req, res) => {
  try {
    const staff = await requireStaffSession("inventory:adjust_stock", toHeaders(req));
    const updated = await adjustDishStock(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ item: updated });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/inventory");
  }
});

app.get("/api/v1/admin/orders", async (req, res) => {
  try {
    const staff = await requireStaffSession("order:read_tenant_all", toHeaders(req));
    const orders = await listAdminOrders(staff.tenant.restaurantId, {
      status: typeof req.query.status === "string" ? req.query.status : null,
      orderType: typeof req.query.orderType === "string" ? req.query.orderType : null,
      search: typeof req.query.search === "string" ? req.query.search : null,
    });
    res.json({ orders });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/orders");
  }
});

app.patch("/api/v1/admin/orders/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("order:read_tenant_all", toHeaders(req));
    const body = req.body;
    if (body?.action === "status") {
      const order = await transitionAdminOrderStatus(
        staff.tenant.restaurantId,
        req.params.id,
        body.status,
        { userId: staff.user.id, role: staff.role },
        body.note
      );
      res.json({ order });
      return;
    }
    if (body?.action === "delivery") {
      const order = await updateAdminOrderDelivery(
        staff.tenant.restaurantId,
        req.params.id,
        body,
        { userId: staff.user.id, role: staff.role }
      );
      res.json({ order });
      return;
    }
    if (body?.action === "collect_payment") {
      const order = await markOrderPaidManually(
        staff.tenant.restaurantId,
        req.params.id,
        { userId: staff.user.id, role: staff.role }
      );
      res.json({ order });
      return;
    }
    throw new ValidationError("Unsupported order action");
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/orders/:id");
  }
});

// Admin Tables & POS
app.get("/api/v1/admin/tables", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:read", toHeaders(req));
    const tables = await listTablesWithStatus(staff.tenant.restaurantId, true);
    res.json({ tables });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/tables");
  }
});

app.post("/api/v1/admin/tables", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:write_rotate_qr", toHeaders(req));
    const table = await createDiningTable(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ table });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/tables");
  }
});

app.patch("/api/v1/admin/tables/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:write_rotate_qr", toHeaders(req));
    const table = await updateDiningTable(staff.tenant.restaurantId, req.params.id, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ table });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/tables/:id");
  }
});

app.get("/api/v1/admin/pos", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:pos_collect", toHeaders(req));
    const tables = await listPosTablesSummary(staff.tenant.restaurantId, staff.role);
    res.json({ tables });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/pos");
  }
});

app.get("/api/v1/admin/pos/:sessionOrTableId", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:pos_collect", toHeaders(req));
    const bill = await getPosSessionBill(
      staff.tenant.restaurantId,
      req.params.sessionOrTableId,
      staff.role
    );
    res.json(bill);
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/pos/:sessionOrTableId");
  }
});

app.post("/api/v1/admin/pos/collect", async (req, res) => {
  try {
    const staff = await requireStaffSession("tables:pos_collect", toHeaders(req));
    const payment = await collectPosPayment(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(payment.idempotentReplay ? 200 : 201).json(payment);
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/pos/collect");
  }
});

// Coupons, Staff, Attendance, Holidays, Leaves, Payroll, Reports, Audit
app.get("/api/v1/admin/coupons", async (req, res) => {
  try {
    const staff = await requireStaffSession("coupons:read_admin", toHeaders(req));
    const coupons = await listAdminCoupons(staff.tenant.restaurantId);
    res.json({ coupons });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/coupons");
  }
});

app.post("/api/v1/admin/coupons", async (req, res) => {
  try {
    const staff = await requireStaffSession("coupons:write", toHeaders(req));
    const coupon = await createAdminCoupon(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ coupon });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/coupons");
  }
});

app.patch("/api/v1/admin/coupons/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("coupons:write", toHeaders(req));
    const coupon = await updateAdminCoupon(
      staff.tenant.restaurantId,
      req.params.id,
      req.body,
      { userId: staff.user.id, role: staff.role }
    );
    res.json({ coupon });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/coupons/:id");
  }
});

app.delete("/api/v1/admin/coupons/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("coupons:write", toHeaders(req));
    const result = await deleteAdminCoupon(staff.tenant.restaurantId, req.params.id, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json(result);
  } catch (err) {
    sendError(res, err, "DELETE /api/v1/admin/coupons/:id");
  }
});

app.get("/api/v1/admin/staff", async (req, res) => {
  try {
    const mode = typeof req.query.mode === "string" ? req.query.mode : "full";
    if (mode === "dispatch") {
      const staff = await requireStaffSession("order:fulfill_handoff", toHeaders(req));
      const all = await listAdminStaff(staff.tenant.restaurantId, false);
      res.json({
        staff: all.map((m) => ({
          id: m.id,
          name: m.name,
          role: m.role,
          isActive: m.isActive,
        })),
      });
      return;
    }
    const staff = await requireStaffSession("staff:read", toHeaders(req));
    const members = await listAdminStaff(staff.tenant.restaurantId, true);
    res.json({ staff: members });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/staff");
  }
});

app.post("/api/v1/admin/staff", async (req, res) => {
  try {
    const staff = await requireStaffSession("staff:invite_manage", toHeaders(req));
    const member = await createAdminStaffMember(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ member });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/staff");
  }
});

app.patch("/api/v1/admin/staff/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("staff:invite_manage", toHeaders(req));
    const member = await updateAdminStaffMember(
      staff.tenant.restaurantId,
      req.params.id,
      req.body,
      { userId: staff.user.id, role: staff.role }
    );
    res.json({ member });
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/staff/:id");
  }
});

app.get("/api/v1/admin/attendance", async (req, res) => {
  try {
    const staff = await requireStaffSession("attendance:read", toHeaders(req));
    const now = new Date();
    const year = Number(req.query.year || now.getFullYear());
    const month = Number(req.query.month || now.getMonth() + 1);
    const data = await getMonthlyAttendanceOverview(
      staff.tenant.restaurantId,
      year,
      month,
      staff.role
    );
    res.json(data);
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/attendance");
  }
});

app.post("/api/v1/admin/attendance", async (req, res) => {
  try {
    const staff = await requireStaffSession("attendance:write", toHeaders(req));
    const record = await markStaffAttendance(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ record });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/attendance");
  }
});

app.post("/api/v1/admin/holidays", async (req, res) => {
  try {
    const staff = await requireStaffSession("holidays:manage", toHeaders(req));
    const holiday = await createRestaurantHoliday(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ holiday });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/holidays");
  }
});

app.delete("/api/v1/admin/holidays/:id", async (req, res) => {
  try {
    const staff = await requireStaffSession("holidays:manage", toHeaders(req));
    const holiday = await deleteRestaurantHoliday(staff.tenant.restaurantId, req.params.id, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ holiday });
  } catch (err) {
    sendError(res, err, "DELETE /api/v1/admin/holidays/:id");
  }
});

app.post("/api/v1/admin/leaves", async (req, res) => {
  try {
    const staff = await requireStaffSession("holidays:manage", toHeaders(req));
    const leave = await createOrUpdateLeaveRecord(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ leave });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/leaves");
  }
});

app.get("/api/v1/admin/payroll", async (req, res) => {
  try {
    const staff = await requireStaffSession("payroll:read", toHeaders(req));
    const now = new Date();
    const year = Number(req.query.year || now.getFullYear());
    const month = Number(req.query.month || now.getMonth() + 1);
    const records = await listOrPreviewPayroll(staff.tenant.restaurantId, year, month, staff.role);
    res.json({ year, month, records });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/payroll");
  }
});

app.post("/api/v1/admin/payroll", async (req, res) => {
  try {
    const staff = await requireStaffSession("payroll:write", toHeaders(req));
    const record = await generatePayrollRecord(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.status(201).json({ record });
  } catch (err) {
    sendError(res, err, "POST /api/v1/admin/payroll");
  }
});

app.get("/api/v1/admin/customers", async (req, res) => {
  try {
    const staff = await requireStaffSession("customers:read", toHeaders(req));
    const customers = await listAdminCustomers(staff.tenant.restaurantId);
    res.json({ customers });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/customers");
  }
});

app.get("/api/v1/admin/reports/payments", async (req, res) => {
  try {
    const staff = await requireStaffSession("reports:financial", toHeaders(req));
    const payments = await listAdminPaymentReports(staff.tenant.restaurantId);
    res.json({ payments });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/reports/payments");
  }
});

app.get("/api/v1/admin/audit", async (req, res) => {
  try {
    const staff = await requireStaffSession("audit:read", toHeaders(req));
    const logs = await listAdminAuditLogs(staff.tenant.restaurantId);
    res.json({ logs });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/audit");
  }
});

app.get("/api/v1/admin/settings", async (req, res) => {
  try {
    const staff = await requireStaffSession("settings:read", toHeaders(req));
    const settings = await getAdminSettingsData(staff.tenant.restaurantId);
    res.json(settings);
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/settings");
  }
});

app.patch("/api/v1/admin/settings", async (req, res) => {
  try {
    const staff = await requireStaffSession("settings:write_general", toHeaders(req));
    const settings = await updateAdminSettings(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json(settings);
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/admin/settings");
  }
});

app.get("/api/v1/admin/settings/payments", async (req, res) => {
  try {
    const staff = await requireStaffSession("settings:read", toHeaders(req));
    const gateway = await getAdminPaymentGatewayConfig(staff.tenant.restaurantId);
    res.json({ gateway });
  } catch (err) {
    sendError(res, err, "GET /api/v1/admin/settings/payments");
  }
});

app.put("/api/v1/admin/settings/payments", async (req, res) => {
  try {
    const staff = await requireStaffSession("settings:write_general", toHeaders(req));
    const gateway = await upsertAdminRazorpayConfig(staff.tenant.restaurantId, req.body, {
      userId: staff.user.id,
      role: staff.role,
    });
    res.json({ gateway });
  } catch (err) {
    sendError(res, err, "PUT /api/v1/admin/settings/payments");
  }
});

// Restricted Delivery Partner Workspace
app.get("/api/v1/delivery-partner/assignments", async (req, res) => {
  try {
    const staff = await requireStaffSession("delivery:partner_workspace", toHeaders(req));
    const assignments = await listPartnerAssignedDeliveries(
      staff.tenant.restaurantId,
      staff.memberId,
      staff.role
    );
    res.json({ assignments });
  } catch (err) {
    sendError(res, err, "GET /api/v1/delivery-partner/assignments");
  }
});

app.patch("/api/v1/delivery-partner/assignments/:id/status", async (req, res) => {
  try {
    const staff = await requireStaffSession("delivery:partner_workspace", toHeaders(req));
    const result = await updatePartnerDeliveryProgress(
      staff.tenant.restaurantId,
      req.params.id,
      req.body,
      { userId: staff.user.id, memberId: staff.memberId, role: staff.role }
    );
    res.json(result);
  } catch (err) {
    sendError(res, err, "PATCH /api/v1/delivery-partner/assignments/:id/status");
  }
});

app.post("/api/v1/delivery-partner/assignments/:id/location", async (req, res) => {
  try {
    const staff = await requireStaffSession("delivery:partner_workspace", toHeaders(req));
    const location = await recordPartnerLocationPing(
      staff.tenant.restaurantId,
      req.params.id,
      req.body,
      { userId: staff.user.id, memberId: staff.memberId, role: staff.role }
    );
    res.status(201).json({ location });
  } catch (err) {
    sendError(res, err, "POST /api/v1/delivery-partner/assignments/:id/location");
  }
});

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: Array.from(ALLOWED_ORIGINS),
    credentials: true,
  },
});

registerSocketServer(io);

io.on("connection", async (socket) => {
  const rawHeaders = new Headers();
  for (const [k, v] of Object.entries(socket.handshake.headers)) {
    if (typeof v === "string") rawHeaders.set(k, v);
  }
  const authSurface =
    socket.handshake.auth?.surface === "admin" ||
    String(socket.handshake.headers.origin || "").includes(":3001")
      ? "admin"
      : "customer";

  const ctx = await getAuthContext(rawHeaders, authSurface).catch(() => null);
  const tenantId = ctx?.tenant.restaurantId;

  socket.on("join:admin", () => {
    if (!ctx?.staffMember?.isActive || !hasPermission(ctx.effectiveRole, "realtime:join_admin")) {
      socket.emit("error:unauthorized", { message: "Staff admin room denied" });
      return;
    }
    if (tenantId) socket.join(`restaurant:${tenantId}:admin`);
  });

  socket.on("join:kitchen", () => {
    if (!ctx?.staffMember?.isActive || !hasPermission(ctx.effectiveRole, "realtime:join_kitchen")) {
      socket.emit("error:unauthorized", { message: "Kitchen room denied" });
      return;
    }
    if (tenantId) socket.join(`restaurant:${tenantId}:kitchen`);
  });

  socket.on("join:delivery_partner", () => {
    if (
      !ctx?.staffMember?.isActive ||
      !hasPermission(ctx.effectiveRole, "delivery:partner_workspace")
    ) {
      socket.emit("error:unauthorized", { message: "Delivery partner room denied" });
      return;
    }
    socket.join(`delivery_partner:${ctx.staffMember.id}`);
  });

  socket.on(
    "join:order",
    async (payload: { orderNumber?: string; token?: string; phone?: string }) => {
      if (!tenantId || !payload?.orderNumber) return;
      try {
        await getOrderTrackingDetail(
          tenantId,
          payload.orderNumber,
          { userId: ctx?.user?.id ?? null, isStaff: Boolean(ctx?.staffMember?.isActive) },
          { trackingToken: payload.token, phone: payload.phone }
        );
        socket.join(`order:${payload.orderNumber.trim().toUpperCase()}`);
      } catch {
        socket.emit("error:unauthorized", { message: "Order room access denied" });
      }
    }
  );

  socket.on("join:table_session", async (payload: { tableSessionId?: string }) => {
    if (!tenantId || !payload?.tableSessionId) return;
    socket.join(`table_session:${payload.tableSessionId}`);
  });
});

// Keep imports referenced so unused helpers don't warn on lint
void orderStatusEvents;
void restaurantMembers;
void staffProfiles;

httpServer.listen(PORT, () => {
  console.log(`[api:${PORT}] RestaurantOS Shared Backend API + Socket.IO ready at ${getApiAppUrl()}`);
});
