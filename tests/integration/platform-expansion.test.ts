import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeAppPool, withTenantTransaction } from "@/db";
import {
  createAdminCategory,
  createAdminDish,
  deleteAdminCategory,
  getPublicStorefrontData,
  listAdminCategories,
  updateAdminDish,
} from "@/modules/catalog/service";
import { createAdminCoupon, validateCouponPublic } from "@/modules/coupons/service";
import {
  createRestaurantHoliday,
  getMonthlyAttendanceOverview,
  markStaffAttendance,
} from "@/modules/attendance/service";
import {
  listPartnerAssignedDeliveries,
  recordPartnerLocationPing,
  updatePartnerDeliveryProgress,
} from "@/modules/delivery/service";
import {
  placeOrder,
  transitionAdminOrderStatus,
  updateAdminOrderDelivery,
} from "@/modules/orders/service";
import { generatePayrollRecord, listOrPreviewPayroll } from "@/modules/payroll/service";
import {
  createRazorpayOrderForCustomerOrder,
  getAdminPaymentGatewayConfig,
  resolveRazorpayMerchantConfig,
  upsertAdminRazorpayConfig,
  verifyRazorpayCustomerPayment,
} from "@/modules/payments/service";
import { collectPosPayment, getPosSessionBill } from "@/modules/pos/service";
import {
  acknowledgeThankYouPopup,
  createDiningTable,
  requestFinalBillForTable,
  validateTableForDineIn,
} from "@/modules/tables/service";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";
import { auth } from "@/server/auth";
import { ConflictError } from "@/server/errors";
import { withSuperuserClient } from "../helpers/pg-test-helpers";

describe("Full Platform Expansion Integration (Tables/POS, HR/Payroll, Delivery Partner)", () => {
  let restaurantId: string;
  let categoryId: string;
  let ownerUserId: string;
  let ownerMemberId: string;
  let deliveryMemberId: string;
  let createdDishId: string;
  let extraTempDishId: string | undefined;
  let createdCouponId: string;
  let createdTableId: string;
  let createdHolidayId: string;
  let customerUserId: string;
  const createdOrderIds: string[] = [];
  const createdEmails: string[] = [];

  beforeAll(async () => {
    const tenant = await resolveTenantContext();
    restaurantId = tenant.restaurantId;

    const storefront = await getPublicStorefrontData();
    categoryId = storefront.categories[0]!.id;

    await withTenantTransaction(restaurantId, async (tx) => {
      const members = await tx.query.restaurantMembers.findMany();
      const owner = members.find((m) => m.role === "owner") ?? members[0]!;
      ownerUserId = owner.userId;
      ownerMemberId = owner.id;
      const partner = members.find((m) => m.role === "delivery_partner") ?? owner;
      deliveryMemberId = partner.id;
    });

    const custEmail = `exp-cust-${crypto.randomUUID()}@example.com`;
    createdEmails.push(custEmail);
    const res = await auth.api.signUpEmail({
      body: {
        name: "Expansion Tester",
        email: custEmail,
        password: "Password123!",
        phone: "+919876500199",
      },
    });
    customerUserId = res.user.id;
  });

  afterAll(async () => {
    await withSuperuserClient(async (c) => {
      for (const orderId of createdOrderIds) {
        await c.query("DELETE FROM public.outbox_events WHERE aggregate_id = $1", [orderId]);
        await c.query("DELETE FROM public.orders WHERE id = $1", [orderId]);
      }
      if (createdTableId) {
        await c.query("DELETE FROM public.table_sessions WHERE dining_table_id = $1", [createdTableId]);
        await c.query("DELETE FROM public.dining_tables WHERE id = $1", [createdTableId]);
      }
      if (createdDishId) {
        await c.query("DELETE FROM public.dishes WHERE id = $1", [createdDishId]);
      }
      if (extraTempDishId) {
        await c.query("DELETE FROM public.dishes WHERE id = $1", [extraTempDishId]);
      }
      if (createdCouponId) {
        await c.query("DELETE FROM public.coupons WHERE id = $1", [createdCouponId]);
      }
      if (createdHolidayId) {
        await c.query("DELETE FROM public.holidays WHERE id = $1", [createdHolidayId]);
      }
      await c.query(
        "DELETE FROM public.payroll_records WHERE restaurant_id = $1 AND period_year = 2027 AND period_month = 2",
        [restaurantId]
      );
      await c.query(
        "DELETE FROM public.staff_attendance WHERE restaurant_id = $1 AND attendance_date BETWEEN '2027-02-01' AND '2027-02-28'",
        [restaurantId]
      );
      for (const email of createdEmails) {
        await c.query('DELETE FROM public."user" WHERE email = $1', [email]);
      }
    });
    await closeAppPool();
  });

  it("supports discounted dishes, dish-scoped coupons, QR table sessions, split POS settlement, HR payroll, and delivery partner pings", async () => {
    // 1. Discounted dish + cost price + dish-scoped coupon
    const dish = await createAdminDish(
      restaurantId,
      {
        categoryId,
        name: `Expansion Paneer ${Date.now()}`,
        priceMinor: 40000,
        discountedPriceMinor: 30000,
        costPriceMinor: 12000,
        trackInventory: true,
        stockQuantity: 10,
      },
      { userId: ownerUserId, role: "owner" }
    );
    createdDishId = dish.id;

    const couponCode = `EXP${Date.now().toString().slice(-5)}`;
    const coupon = await createAdminCoupon(
      restaurantId,
      {
        code: couponCode,
        discountType: "fixed_amount",
        discountValue: 5000,
        minOrderMinor: 20000,
        applicableDishIds: [createdDishId],
        validFrom: "2026-01-01T00:00:00Z",
        validUntil: "2028-12-31T23:59:59Z",
        isActive: true,
      },
      { userId: ownerUserId, role: "owner" }
    );
    createdCouponId = coupon.id;

    const couponValid = await validateCouponPublic(restaurantId, {
      code: couponCode,
      subtotalMinor: 30000,
      userId: customerUserId,
      items: [{ dishId: createdDishId, categoryId, lineTotalMinor: 30000 }],
    });
    expect(couponValid.discountMinor).toBe(5000);

    // 2. Dining table QR validation -> Dine-in order -> Request bill -> Partial & Final POS settlement
    const tableNum = `X-${Date.now().toString().slice(-4)}`;
    const tbl = await createDiningTable(
      restaurantId,
      { tableNumber: tableNum, zone: "Terrace", capacity: 4 },
      { userId: ownerUserId, role: "owner" }
    );
    createdTableId = tbl.id;

    const validatedTbl = await validateTableForDineIn(restaurantId, {
      tableNumber: tbl.tableNumber,
      qrToken: tbl.qrToken,
    });
    expect(validatedTbl.table.id).toBe(tbl.id);

    const dineInOrder = await placeOrder(
      restaurantId,
      {
        orderType: "dine_in",
        paymentMethod: "pay_at_counter",
        diningTableId: tbl.id,
        tableNumber: tbl.tableNumber,
        qrToken: tbl.qrToken,
        customerName: "Expansion Tester",
        customerPhone: "+919876500199",
        items: [{ dishId: createdDishId, quantity: 1 }],
      },
      { userId: customerUserId, role: "customer" }
    );
    createdOrderIds.push(dineInOrder.order.id);
    expect(dineInOrder.order.tableSessionId).toBeTruthy();
    expect(dineInOrder.order.subtotalMinor).toBe(30000);

    const sessionId = dineInOrder.order.tableSessionId!;
    const billReq = await requestFinalBillForTable(
      restaurantId,
      { sessionId },
      { userId: customerUserId, role: "customer" }
    );
    expect(billReq.status).toBe("bill_requested");

    const posBill = await getPosSessionBill(restaurantId, sessionId, "cashier");
    expect(posBill.totals.outstandingMinor).toBe(dineInOrder.order.totalMinor);

    // Partial payment (10000 minor) then remaining balance
    const partial = await collectPosPayment(
      restaurantId,
      { tableSessionId: sessionId, amountMinor: 10000, method: "cash" },
      { userId: ownerUserId, role: "cashier" }
    );
    expect(partial.settled).toBe(false);
    expect(partial.idempotentReplay).toBe(false);
    const remainingAfterPartial = partial.remainingMinor!;
    expect(remainingAfterPartial).toBe(dineInOrder.order.totalMinor - 10000);

    // Prevent overpayment
    await expect(
      collectPosPayment(
        restaurantId,
        { tableSessionId: sessionId, amountMinor: remainingAfterPartial + 500, method: "upi" },
        { userId: ownerUserId, role: "cashier" }
      )
    ).rejects.toThrow();

    const settled = await collectPosPayment(
      restaurantId,
      { tableSessionId: sessionId, amountMinor: remainingAfterPartial, method: "upi" },
      { userId: ownerUserId, role: "cashier" }
    );
    expect(settled.settled).toBe(true);
    expect(settled.remainingMinor).toBe(0);

    // Settled session cannot be paid again
    await expect(
      collectPosPayment(
        restaurantId,
        { tableSessionId: sessionId, amountMinor: 100, method: "cash" },
        { userId: ownerUserId, role: "cashier" }
      )
    ).rejects.toThrow(ConflictError);

    const acked = await acknowledgeThankYouPopup(restaurantId, sessionId);
    expect(acked.thankYouShownAt).not.toBeNull();

    // 3. Delivery assignment + partner workspace + GPS ping + COD completion
    const delOrder = await placeOrder(
      restaurantId,
      {
        orderType: "delivery",
        paymentMethod: "cash_on_delivery",
        customerName: "Expansion Tester",
        customerPhone: "+919876500199",
        deliveryAddress: { line1: "100 Feet Rd", city: "Bengaluru", postalCode: "560038" },
        items: [{ dishId: createdDishId, quantity: 1 }],
      },
      { userId: customerUserId, role: "customer" }
    );
    createdOrderIds.push(delOrder.order.id);

    await transitionAdminOrderStatus(restaurantId, delOrder.order.id, "confirmed", {
      userId: ownerUserId,
      role: "owner",
    });
    await transitionAdminOrderStatus(restaurantId, delOrder.order.id, "preparing", {
      userId: ownerUserId,
      role: "owner",
    });
    await transitionAdminOrderStatus(restaurantId, delOrder.order.id, "ready", {
      userId: ownerUserId,
      role: "owner",
    });

    const assigned = await updateAdminOrderDelivery(
      restaurantId,
      delOrder.order.id,
      { assignedStaffId: deliveryMemberId, deliveryStatus: "assigned" },
      { userId: ownerUserId, role: "owner" }
    );
    expect(assigned.deliveryAssignment?.partnerMemberId).toBe(deliveryMemberId);

    const partnerRuns = await listPartnerAssignedDeliveries(
      restaurantId,
      deliveryMemberId,
      "delivery_partner"
    );
    const run = partnerRuns.find((r) => r.orderId === delOrder.order.id)!;
    expect(run).toBeDefined();

    const ping = await recordPartnerLocationPing(
      restaurantId,
      run.assignmentId,
      { latitude: 12.9716, longitude: 77.6412, accuracyMeters: 15 },
      { userId: ownerUserId, memberId: deliveryMemberId, role: "delivery_partner" }
    );
    expect(ping.latitude).toBeCloseTo(12.9716, 3);

    const finishedRun = await updatePartnerDeliveryProgress(
      restaurantId,
      run.assignmentId,
      { status: "delivered", collectCod: true },
      { userId: ownerUserId, memberId: deliveryMemberId, role: "delivery_partner" }
    );
    expect(finishedRun.orderStatus).toBe("completed");
    expect(finishedRun.paymentStatus).toBe("paid");

    // 4. Attendance, holiday, and payroll calculation (Feb 2027)
    const hol = await createRestaurantHoliday(
      restaurantId,
      { holidayDate: "2027-02-15", name: "Test Holiday", isPaid: true },
      { userId: ownerUserId, role: "owner" }
    );
    createdHolidayId = hol.id;

    await markStaffAttendance(
      restaurantId,
      { memberId: ownerMemberId, attendanceDate: "2027-02-01", status: "present" },
      { userId: ownerUserId, role: "owner" }
    );
    await markStaffAttendance(
      restaurantId,
      { memberId: ownerMemberId, attendanceDate: "2027-02-02", status: "absent" },
      { userId: ownerUserId, role: "owner" }
    );

    const attOverview = await getMonthlyAttendanceOverview(restaurantId, 2027, 2, "owner");
    const ownerAtt = attOverview.staffSummary.find((s) => s.memberId === ownerMemberId)!;
    expect(ownerAtt.presentDays).toBe(1);
    expect(ownerAtt.absentDays).toBe(1);
    expect(ownerAtt.holidayDays).toBeGreaterThanOrEqual(1);

    const previews = await listOrPreviewPayroll(restaurantId, 2027, 2, "owner");
    const ownerPreview = previews.find((p) => p.memberId === ownerMemberId)!;
    expect(ownerPreview.deductionMinor).toBeGreaterThan(0);

    const savedPayroll = await generatePayrollRecord(
      restaurantId,
      {
        memberId: ownerMemberId,
        periodYear: 2027,
        periodMonth: 2,
        bonusMinor: 50000,
        extraDeductionMinor: 0,
        status: "finalized",
      },
      { userId: ownerUserId, role: "owner" }
    );
    expect(savedPayroll.bonusMinor).toBe(50000);
    expect(savedPayroll.status).toBe("finalized");

    // 5. Razorpay HMAC payment verification (rejects forged signature, verifies valid HMAC)
    const prevProvider = process.env.PAYMENT_PROVIDER;
    const prevKeyId = process.env.RAZORPAY_KEY_ID;
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
    try {
      process.env.PAYMENT_PROVIDER = "razorpay";
      const rzpOrder = await placeOrder(
        restaurantId,
        {
          orderType: "takeaway",
          paymentMethod: "pay_at_counter",
          customerName: "Expansion Tester",
          customerPhone: "+919876500199",
          items: [{ dishId: createdDishId, quantity: 1 }],
        },
        { userId: customerUserId, role: "customer" }
      );
      createdOrderIds.push(rzpOrder.order.id);

      // Test dev adapter creation & HMAC verification
      delete process.env.RAZORPAY_KEY_ID;
      delete process.env.RAZORPAY_KEY_SECRET;
      const rzpCreate = await createRazorpayOrderForCustomerOrder(
        restaurantId,
        rzpOrder.order.orderNumber
      );
      expect(rzpCreate.razorpayOrderId).toMatch(/^order_dev_/);

      await expect(
        verifyRazorpayCustomerPayment(
          restaurantId,
          {
            orderNumber: rzpOrder.order.orderNumber,
            razorpayOrderId: rzpCreate.razorpayOrderId,
            razorpayPaymentId: "pay_test_123",
            razorpaySignature: "0".repeat(64),
          },
          { userId: customerUserId, role: "customer" }
        )
      ).rejects.toThrow();

      const devSecret = `dev_adapter_secret_${process.env.BETTER_AUTH_SECRET || "local"}`;
      const validSig = crypto
        .createHmac("sha256", devSecret)
        .update(`${rzpCreate.razorpayOrderId}|pay_test_123`)
        .digest("hex");

      const verifiedOrder = await verifyRazorpayCustomerPayment(
        restaurantId,
        {
          orderNumber: rzpOrder.order.orderNumber,
          razorpayOrderId: rzpCreate.razorpayOrderId,
          razorpayPaymentId: "pay_test_123",
          razorpaySignature: validSig,
        },
        { userId: customerUserId, role: "customer" }
      );
      expect(verifiedOrder.paymentStatus).toBe("paid");
      expect(verifiedOrder.status).toBe("confirmed");
    } finally {
      process.env.PAYMENT_PROVIDER = prevProvider;
      if (prevKeyId !== undefined) process.env.RAZORPAY_KEY_ID = prevKeyId;
      if (prevKeySecret !== undefined) process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
    }

    // 6. Category deletion: direct 1-click delete removes category & its active dishes without requiring prompt,
    // while optional reassignToCategoryId moves dishes cleanly when provided
    const tempCatMove = await createAdminCategory(
      restaurantId,
      { name: `Temp Move Cat ${Date.now()}` },
      { userId: ownerUserId, role: "owner" }
    );
    await updateAdminDish(
      restaurantId,
      createdDishId,
      { categoryId: tempCatMove.id },
      { userId: ownerUserId, role: "owner" }
    );
    const removedMoved = await deleteAdminCategory(
      restaurantId,
      tempCatMove.id,
      { userId: ownerUserId, role: "owner" },
      { reassignToCategoryId: categoryId }
    );
    expect(removedMoved.id).toBe(tempCatMove.id);
    expect(removedMoved.reassignedDishCount).toBeGreaterThanOrEqual(1);

    const tempCatDirect = await createAdminCategory(
      restaurantId,
      { name: `Temp Direct Cat ${Date.now()}` },
      { userId: ownerUserId, role: "owner" }
    );
    const tempDish = await createAdminDish(
      restaurantId,
      {
        categoryId: tempCatDirect.id,
        name: "Temp Category Dish",
        priceMinor: 15000,
        trackInventory: false,
      },
      { userId: ownerUserId, role: "owner" }
    );
    extraTempDishId = tempDish.id;

    const removedDirect = await deleteAdminCategory(restaurantId, tempCatDirect.id, {
      userId: ownerUserId,
      role: "owner",
    });
    expect(removedDirect.id).toBe(tempCatDirect.id);
    expect(removedDirect.deletedDishCount).toBe(1);

    const remainingCats = await listAdminCategories(restaurantId);
    expect(remainingCats.some((c) => c.id === tempCatMove.id || c.id === tempCatDirect.id)).toBe(
      false
    );
    const updatedStorefront = await getPublicStorefrontData(undefined, true);
    expect(updatedStorefront.dishes.some((d) => d.id === tempDish.id)).toBe(false);

    // 7. Encrypted DB-backed Razorpay Gateway Config -> Storefront onlinePaymentsEnabled -> card_online order
    await upsertAdminRazorpayConfig(
      restaurantId,
      {
        isEnabled: true,
        keyIdPublic: "rzp_test_RealGateway123",
        apiSecret: "secret_test_value_999",
        webhookSecret: "whsec_test_999",
      },
      { userId: ownerUserId, role: "owner" }
    );
    try {
      const gwSummary = await getAdminPaymentGatewayConfig(restaurantId);
      expect(gwSummary.isEnabled).toBe(true);
      expect(gwSummary.mode).toBe("test");
      expect(gwSummary.hasApiSecret).toBe(true);
      expect(gwSummary.keyIdPublic).toBe("rzp_test_RealGateway123");

      const resolvedCfg = await resolveRazorpayMerchantConfig(restaurantId);
      expect(resolvedCfg.isConfigured).toBe(true);
      expect(resolvedCfg.keySecret).toBe("secret_test_value_999");

      const sfWithCard = await getPublicStorefrontData();
      expect(sfWithCard.settings.onlinePaymentsEnabled).toBe(true);
      expect(sfWithCard.settings.razorpayKeyId).toBe("rzp_test_RealGateway123");

      const cardOrder = await placeOrder(
        restaurantId,
        {
          orderType: "takeaway",
          paymentMethod: "card_online",
          customerName: "Card Tester",
          customerPhone: "+919876500199",
          items: [{ dishId: createdDishId, quantity: 1 }],
        },
        { userId: customerUserId, role: "customer" }
      );
      createdOrderIds.push(cardOrder.order.id);
      expect(cardOrder.order.paymentMethod).toBe("card_online");
    } finally {
      await withSuperuserClient(async (c) => {
        await c.query(
          "DELETE FROM public.restaurant_payment_configs WHERE restaurant_id = $1 AND provider = 'razorpay'",
          [restaurantId]
        );
      });
    }
  });
});
