import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeAppPool, getAppDb, withTenantTransaction } from "@/db";
import { createAdminCoupon, validateCouponPublic } from "@/modules/coupons/service";
import { createAdminDish, deleteAdminDish, getPublicStorefrontData } from "@/modules/catalog/service";
import { adjustDishStock, listInventorySnapshot } from "@/modules/inventory/service";
import {
  cancelOrderByCustomer,
  getOrderTrackingDetail,
  placeOrder,
  transitionAdminOrderStatus,
  updateAdminOrderDelivery,
} from "@/modules/orders/service";
import { getAdminOverviewAnalytics } from "@/modules/analytics/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";
import { ConflictError, ForbiddenError, ValidationError } from "@/server/errors";
import { auth } from "@/server/auth";
import { withSuperuserClient } from "../helpers/pg-test-helpers";

describe("End-to-End RestaurantOS Order, Inventory & RBAC Lifecycle", () => {
  let restaurantId: string;
  let categoryId: string;
  let createdDishId: string;
  let createdCouponId: string;
  let staffMemberId: string;
  let staffUserId: string;
  let customerUserId: string;
  const createdOrderIds: string[] = [];
  const createdEmails: string[] = [];

  beforeAll(async () => {
    const tenant = await resolveTenantContext();
    restaurantId = tenant.restaurantId;

    const storefront = await getPublicStorefrontData();
    categoryId = storefront.categories[0]!.id;

    // Fetch an active staff member from seeded restaurant
    const appDb = getAppDb();
    await withTenantTransaction(restaurantId, async (tx) => {
      const members = await tx.query.restaurantMembers.findMany({ limit: 1 });
      staffMemberId = members[0]!.id;
      staffUserId = members[0]!.userId;
    });

    // Create a fresh customer user
    const custEmail = `e2e-cust-${crypto.randomUUID()}@example.com`;
    createdEmails.push(custEmail);
    const res = await auth.api.signUpEmail({
      body: {
        name: "E2E Customer",
        email: custEmail,
        password: "Password123!",
        phone: "+919876500001",
      },
    });
    customerUserId = res.user.id;
    void appDb;
  });

  afterAll(async () => {
    await withSuperuserClient(async (c) => {
      for (const orderId of createdOrderIds) {
        await c.query("DELETE FROM public.outbox_events WHERE aggregate_id = $1", [orderId]);
        await c.query("DELETE FROM public.orders WHERE id = $1", [orderId]);
      }
      if (createdDishId) {
        await c.query("DELETE FROM public.dishes WHERE id = $1", [createdDishId]);
      }
      if (createdCouponId) {
        await c.query("DELETE FROM public.coupons WHERE id = $1", [createdCouponId]);
      }
      for (const email of createdEmails) {
        await c.query('DELETE FROM public."user" WHERE email = $1', [email]);
      }
    });
    await closeAppPool();
  });

  it("executes complete admin dish -> storefront -> coupon -> order -> inventory -> delivery -> analytics lifecycle", async () => {
    // STEP 1 & 2: Admin creates dish with price, image, category, and stock = 3
    const createdDish = await createAdminDish(
      restaurantId,
      {
        categoryId,
        name: `E2E Tandoori Platter ${Date.now()}`,
        description: "Test platter for E2E verification",
        priceMinor: 50000, // INR 500.00
        imageKey: "/images/paneer-tikka.jpg",
        prepMinutes: 20,
        spiceLevel: 2,
        dietaryTags: ["vegetarian"],
        isFeatured: true,
        isAvailable: true,
        trackInventory: true,
        stockQuantity: 3,
        lowStockThreshold: 2,
      },
      { userId: staffUserId, role: "owner" }
    );
    createdDishId = createdDish.id;

    // Create test coupon: 20% off above INR 400 (max INR 150)
    const code = `E2E${Date.now().toString().slice(-5)}`;
    const coupon = await createAdminCoupon(
      restaurantId,
      {
        code,
        description: "E2E 20% Off",
        discountType: "percentage",
        discountValue: 2000, // 20%
        minOrderMinor: 40000,
        maxDiscountMinor: 15000,
        maxTotalUses: 5,
        maxUsesPerCustomer: 2,
        validFrom: "2026-01-01T00:00:00Z",
        validUntil: "2028-12-31T23:59:59Z",
        isActive: true,
      },
      { userId: staffUserId, role: "owner" }
    );
    createdCouponId = coupon.id;

    // STEP 3: Dish appears on customer storefront
    const storefront = await getPublicStorefrontData();
    const publicDish = storefront.dishes.find((d) => d.id === createdDishId);
    expect(publicDish).toBeDefined();
    expect(publicDish!.inStock).toBe(true);
    expect(publicDish!.stockQuantity).toBe(3);

    // STEP 7: Validate coupon on server
    const couponCheck = await validateCouponPublic(restaurantId, {
      code,
      subtotalMinor: 100000, // 2 * 50000 = 100000
      userId: customerUserId,
    });
    // 20% of 100000 = 20000, capped at maxDiscountMinor 15000
    expect(couponCheck.discountMinor).toBe(15000);

    // Reject client attempt to use unconfigured card_online
    await expect(
      placeOrder(
        restaurantId,
        {
          orderType: "delivery",
          paymentMethod: "card_online",
          customerName: "E2E Customer",
          customerPhone: "+919876500001",
          deliveryAddress: { line1: "12 MG Road", city: "Bengaluru", postalCode: "560038" },
          items: [{ dishId: createdDishId, quantity: 1 }],
        },
        { userId: customerUserId, role: "customer" }
      )
    ).rejects.toThrow(ValidationError);

    // STEP 9-12: Place order for qty = 2 (leaves stock = 1), check idempotency replay
    const idemKey = `e2e-idem-${crypto.randomUUID()}`;
    const placed = await placeOrder(
      restaurantId,
      {
        idempotencyKey: idemKey,
        orderType: "delivery",
        paymentMethod: "cash_on_delivery",
        customerName: "E2E Customer",
        customerPhone: "+919876500001",
        customerEmail: "e2e@example.com",
        deliveryAddress: {
          line1: "402 Maple Residency",
          city: "Bengaluru",
          postalCode: "560038",
          landmark: "Near Metro",
        },
        couponCode: code,
        items: [{ dishId: createdDishId, quantity: 2 }],
      },
      { userId: customerUserId, role: "customer" }
    );
    createdOrderIds.push(placed.order.id);
    expect(placed.idempotentReplay).toBe(false);
    expect(placed.order.subtotalMinor).toBe(100000);
    expect(placed.order.discountMinor).toBe(15000);
    expect(placed.order.status).toBe("pending");

    // Idempotent replay does NOT create a second order or double-deduct stock
    const replay = await placeOrder(
      restaurantId,
      {
        idempotencyKey: idemKey,
        orderType: "delivery",
        paymentMethod: "cash_on_delivery",
        customerName: "E2E Customer",
        customerPhone: "+919876500001",
        deliveryAddress: { line1: "402 Maple Residency", city: "Bengaluru", postalCode: "560038" },
        items: [{ dishId: createdDishId, quantity: 2 }],
      },
      { userId: customerUserId, role: "customer" }
    );
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.order.id).toBe(placed.order.id);

    // Verify stock deducted to 1 (low stock)
    const invAfter = await listInventorySnapshot(restaurantId);
    const dishInv = invAfter.items.find((i) => i.dishId === createdDishId)!;
    expect(dishInv.stockQuantity).toBe(1);
    expect(dishInv.stockStatus).toBe("low_stock");

    // Overselling qty = 2 when only 1 left must fail with ConflictError
    await expect(
      placeOrder(
        restaurantId,
        {
          orderType: "takeaway",
          paymentMethod: "pay_at_counter",
          customerName: "Another Guest",
          customerPhone: "+919876500002",
          items: [{ dishId: createdDishId, quantity: 2 }],
        },
        { userId: null, role: "guest" }
      )
    ).rejects.toThrow(ConflictError);

    // Unauthorized customer cannot confirm or transition order status
    await expect(
      transitionAdminOrderStatus(
        restaurantId,
        placed.order.id,
        "confirmed",
        { userId: customerUserId, role: "customer" }
      )
    ).rejects.toThrow(ForbiddenError);

    // STEP 13-16: Admin confirms -> prepares -> marks ready
    const confirmed = await transitionAdminOrderStatus(
      restaurantId,
      placed.order.id,
      "confirmed",
      { userId: staffUserId, role: "owner" }
    );
    expect(confirmed.status).toBe("confirmed");

    const preparing = await transitionAdminOrderStatus(
      restaurantId,
      placed.order.id,
      "preparing",
      { userId: staffUserId, role: "owner" }
    );
    expect(preparing.status).toBe("preparing");

    const ready = await transitionAdminOrderStatus(
      restaurantId,
      placed.order.id,
      "ready",
      { userId: staffUserId, role: "owner" }
    );
    expect(ready.status).toBe("ready");

    // STEP 17-20: Assign delivery staff -> out_for_delivery -> delivered (completed)
    const dispatched = await updateAdminOrderDelivery(
      restaurantId,
      placed.order.id,
      { assignedStaffId: staffMemberId, deliveryStatus: "in_transit" },
      { userId: staffUserId, role: "owner" }
    );
    expect(dispatched.status).toBe("out_for_delivery");
    expect(dispatched.assignedStaffId).toBe(staffMemberId);

    // Customer tracking reflects latest status
    const tracked = await getOrderTrackingDetail(
      restaurantId,
      placed.order.orderNumber,
      { userId: customerUserId, isStaff: false }
    );
    expect(tracked.status).toBe("out_for_delivery");

    const delivered = await updateAdminOrderDelivery(
      restaurantId,
      placed.order.id,
      { deliveryStatus: "delivered" },
      { userId: staffUserId, role: "owner" }
    );
    expect(delivered.status).toBe("completed");
    expect(delivered.deliveryStatus).toBe("delivered");

    // STEP 21: Real analytics reflects completed order & low stock
    const analytics = await getAdminOverviewAnalytics(restaurantId, "today");
    expect(analytics.kpis.todayOrders).toBeGreaterThanOrEqual(1);
    expect(analytics.lowStockDishes.some((d) => d.dishId === createdDishId)).toBe(true);

    // Verify zero-stock auto-unavailable & customer cancellation restoration
    const order2 = await placeOrder(
      restaurantId,
      {
        orderType: "takeaway",
        paymentMethod: "pay_at_counter",
        customerName: "E2E Customer",
        customerPhone: "+919876500001",
        items: [{ dishId: createdDishId, quantity: 1 }],
      },
      { userId: customerUserId, role: "customer" }
    );
    createdOrderIds.push(order2.order.id);

    const storefrontZero = await getPublicStorefrontData();
    expect(storefrontZero.dishes.find((d) => d.id === createdDishId)!.inStock).toBe(false);

    // Customer cancels order2 -> stock restores back to 1 and dish becomes available again
    const cancelled = await cancelOrderByCustomer(
      restaurantId,
      order2.order.orderNumber,
      "Changed mind",
      { userId: customerUserId, role: "customer" }
    );
    expect(cancelled.status).toBe("cancelled");

    const storefrontRestored = await getPublicStorefrontData();
    const restoredDish = storefrontRestored.dishes.find((d) => d.id === createdDishId)!;
    expect(restoredDish.stockQuantity).toBe(1);
    expect(restoredDish.inStock).toBe(true);

    // Manual stock adjustment & clean dish soft-delete
    await adjustDishStock(
      restaurantId,
      { dishId: createdDishId, mode: "set", quantity: 10, reason: "restock" },
      { userId: staffUserId, role: "owner" }
    );
    await deleteAdminDish(restaurantId, createdDishId, {
      userId: staffUserId,
      role: "owner",
    });
    const afterDelete = await getPublicStorefrontData();
    expect(afterDelete.dishes.find((d) => d.id === createdDishId)).toBeUndefined();
  });
});
