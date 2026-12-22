import "dotenv/config";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getAppDb, withTenantTransaction } from "@/db";
import * as schema from "@/db/schema";
import {
  categories,
  coupons,
  customerProfiles,
  diningTables,
  dishInventory,
  dishModifierGroups,
  dishVariants,
  dishes,
  holidays,
  modifierGroups,
  modifierOptions,
  operatingHours,
  restaurantMembers,
  restaurantSettings,
  restaurants,
  staffAttendance,
  staffProfiles,
  user,
} from "@/db/schema";
import { auth } from "@/server/auth";
import { getEnv } from "@/server/env";

async function ensureAuthUser(
  appDb: ReturnType<typeof getAppDb>,
  params: { name: string; email: string; password: string; phone?: string }
): Promise<string> {
  const existing = await appDb
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, params.email))
    .limit(1);

  if (existing[0]) return existing[0].id;

  const signUpRes = await auth.api.signUpEmail({
    body: {
      name: params.name,
      email: params.email,
      password: params.password,
      phone: params.phone,
    },
  });
  return signUpRes.user.id;
}

export async function seedDefaultRestaurant(): Promise<{
  restaurantId: string;
  ownerUserId: string;
}> {
  const env = getEnv();
  if (env.NODE_ENV === "production" && !env.ALLOW_DEV_SEED) {
    throw new Error(
      "Refusing to run development seed credentials in production without ALLOW_DEV_SEED=true"
    );
  }
  const migrationUrl = env.DATABASE_MIGRATION_URL ?? env.DATABASE_URL;
  const adminPool = new Pool({ connectionString: migrationUrl, max: 1 });

  let restaurantId: string;
  let ownerUserId: string;

  try {
    const adminDb = drizzle(adminPool, { schema });

    // 1. Upsert default India-ready restaurant (global root table)
    const existingRestaurants = await adminDb
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.slug, env.DEFAULT_RESTAURANT_SLUG))
      .limit(1);

    if (existingRestaurants[0]) {
      restaurantId = existingRestaurants[0].id;
    } else {
      const [created] = await adminDb
        .insert(restaurants)
        .values({
          slug: env.DEFAULT_RESTAURANT_SLUG,
          name: "Ashish Kitchen",
          legalName: "Spice Garden Hospitality Pvt. Ltd.",
          description:
            "Modern North Indian kitchen serving tandoor classics, slow-simmered curries, dum biryani, and hand-stretched breads.",
          phone: "+919876543210",
          email: "hello@spicegarden.in",
          addressLine1: "12 MG Road, Indiranagar",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560038",
          countryCode: env.DEFAULT_COUNTRY_CODE,
          timezone: env.DEFAULT_TIMEZONE,
          currency: env.DEFAULT_CURRENCY,
          isActive: true,
        })
        .returning({ id: restaurants.id });
      restaurantId = created!.id;
    }

    // 2. Ensure owner and operational staff users exist via Better Auth API
    const appDb = getAppDb();
    ownerUserId = await ensureAuthUser(appDb, {
      name: env.SEED_OWNER_NAME,
      email: env.SEED_OWNER_EMAIL,
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919876543210",
    });

    const chefUserId = await ensureAuthUser(appDb, {
      name: "Rohan Verma",
      email: "chef@spicegarden.in",
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919811140008",
    });

    const managerUserId = await ensureAuthUser(appDb, {
      name: "Meera Nair",
      email: "manager@spicegarden.in",
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919822230011",
    });

    const staffUserId = await ensureAuthUser(appDb, {
      name: "Karan Patel",
      email: "staff@spicegarden.in",
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919833320044",
    });

    const runnerUserId = await ensureAuthUser(appDb, {
      name: "Vikram Singh",
      email: "delivery@spicegarden.in",
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919845120063",
    });

    const customerUserId = await ensureAuthUser(appDb, {
      name: "Ananya Verma",
      email: "customer@spicegarden.in",
      password: env.SEED_OWNER_PASSWORD,
      phone: "+919876500111",
    });

    // 3. Seed all tenant-owned records inside RLS-enforced withTenantTransaction
    await withTenantTransaction(restaurantId, async (tx) => {
      await tx
        .insert(restaurantSettings)
        .values({
          restaurantId,
          taxRateBps: 500,
          taxInclusive: false,
          serviceChargeBps: 0,
          deliveryFeeMinor: 4000,
          minDeliveryOrderMinor: 25000,
          freeDeliveryThresholdMinor: 99900,
          estimatedPrepMinutes: 25,
          acceptingOrders: true,
          autoAcceptOrders: false,
          allowGuestCheckout: true,
          customerCancelGraceSeconds: 120,
        })
        .onConflictDoNothing();

      const existingHours = await tx
        .select({ id: operatingHours.id })
        .from(operatingHours)
        .where(eq(operatingHours.restaurantId, restaurantId))
        .limit(1);

      if (existingHours.length === 0) {
        await tx.insert(operatingHours).values(
          [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
            restaurantId,
            dayOfWeek: dow,
            openTime: "11:00:00",
            closeTime: "23:00:00",
            isClosed: false,
            sortOrder: 0,
          }))
        );
      }

      await tx
        .insert(restaurantMembers)
        .values([
          { restaurantId, userId: ownerUserId, role: "owner", isActive: true },
          { restaurantId, userId: managerUserId, role: "manager", isActive: true, invitedBy: ownerUserId },
          { restaurantId, userId: staffUserId, role: "staff", isActive: true, invitedBy: ownerUserId },
          { restaurantId, userId: chefUserId, role: "kitchen", isActive: true, invitedBy: ownerUserId },
          { restaurantId, userId: runnerUserId, role: "delivery_partner", isActive: true, invitedBy: ownerUserId },
        ])
        .onConflictDoNothing();

      // Upgrade prior cashier delivery seed user cleanly to delivery_partner if already seeded
      await tx
        .update(restaurantMembers)
        .set({ role: "delivery_partner", updatedAt: new Date() })
        .where(
          and(
            eq(restaurantMembers.restaurantId, restaurantId),
            eq(restaurantMembers.userId, runnerUserId)
          )
        );

      // Seed customer profile for sample customer account
      await tx
        .insert(customerProfiles)
        .values({
          restaurantId,
          userId: customerUserId,
          name: "Ananya Verma",
          email: "customer@spicegarden.in",
          phone: "+919876500111",
        })
        .onConflictDoNothing();

      // Seed HR profiles for staff members (salary & employee IDs)
      const allMembers = await tx
        .select()
        .from(restaurantMembers)
        .where(eq(restaurantMembers.restaurantId, restaurantId));

      const hrMeta: Record<string, { code: string; designation: string; phone: string; salary: number }> = {
        [ownerUserId]: { code: "EMP-001", designation: "Owner & Executive Director", phone: "+919876543210", salary: 9500000 },
        [managerUserId]: { code: "EMP-002", designation: "Restaurant Manager", phone: "+919822230011", salary: 5500000 },
        [staffUserId]: { code: "EMP-003", designation: "Front Desk & POS Cashier", phone: "+919833320044", salary: 2800000 },
        [chefUserId]: { code: "EMP-004", designation: "Head Chef", phone: "+919811140008", salary: 4800000 },
        [runnerUserId]: { code: "EMP-005", designation: "Delivery Partner", phone: "+919845120063", salary: 2400000 },
      };

      const todayStr = new Date().toISOString().slice(0, 10);
      for (const m of allMembers) {
        const meta = hrMeta[m.userId];
        if (!meta) continue;
        await tx
          .insert(staffProfiles)
          .values({
            restaurantId,
            memberId: m.id,
            employeeCode: meta.code,
            designation: meta.designation,
            phone: meta.phone,
            joiningDate: "2026-01-15",
            monthlySalaryMinor: meta.salary,
            workingDaysPerMonth: 26,
            employmentStatus: "active",
          })
          .onConflictDoNothing();

        await tx
          .insert(staffAttendance)
          .values({
            restaurantId,
            memberId: m.id,
            attendanceDate: todayStr,
            status: "present",
            checkInTime: "09:30",
            recordedByUserId: ownerUserId,
          })
          .onConflictDoNothing();
      }

      await tx
        .insert(holidays)
        .values([
          { restaurantId, holidayDate: "2026-12-25", name: "Christmas Day", isPaid: true },
          { restaurantId, holidayDate: "2027-01-26", name: "Republic Day", isPaid: true },
        ])
        .onConflictDoNothing();

      // Ensure 5 menu categories idempotently
      const categoryDefs = [
        {
          name: "Tandoori Starters",
          slug: "tandoori-starters",
          description: "Charcoal-grilled kebabs, tikkas, and smoky small plates",
          sortOrder: 1,
        },
        {
          name: "Signature Curries",
          slug: "signature-curries",
          description: "Slow-simmered gravies finished with whole roasted spices",
          sortOrder: 2,
        },
        {
          name: "Biryani & Rice",
          slug: "biryani-and-rice",
          description: "Saffron basmati sealed on dum with aromatic whole spices",
          sortOrder: 3,
        },
        {
          name: "Breads & Sides",
          slug: "breads-and-sides",
          description: "Hand-stretched tandoor naans, rotis, and accompaniments",
          sortOrder: 4,
        },
        {
          name: "Drinks & Desserts",
          slug: "drinks-and-desserts",
          description: "Chilled craft lassis and warm Indian sweets",
          sortOrder: 5,
        },
      ];

      await tx
        .insert(categories)
        .values(categoryDefs.map((c) => ({ restaurantId, ...c, isActive: true })))
        .onConflictDoNothing();

      const allCats = await tx
        .select()
        .from(categories)
        .where(eq(categories.restaurantId, restaurantId));
      const catIdBySlug = new Map(allCats.map((c) => [c.slug, c.id]));

      // Ensure modifier groups ("Spice Preference" + "Add-ons")
      const existingModGroups = await tx
        .select()
        .from(modifierGroups)
        .where(eq(modifierGroups.restaurantId, restaurantId));

      let spiceGroupId = existingModGroups.find((g) => g.name === "Spice Preference")?.id;
      if (!spiceGroupId) {
        const [spiceGroup] = await tx
          .insert(modifierGroups)
          .values({
            restaurantId,
            name: "Spice Preference",
            minSelect: 1,
            maxSelect: 1,
            isRequired: true,
          })
          .returning({ id: modifierGroups.id });
        spiceGroupId = spiceGroup!.id;

        await tx.insert(modifierOptions).values([
          { restaurantId, groupId: spiceGroupId, name: "Mild", priceDeltaMinor: 0, sortOrder: 1 },
          { restaurantId, groupId: spiceGroupId, name: "Medium", priceDeltaMinor: 0, sortOrder: 2 },
          { restaurantId, groupId: spiceGroupId, name: "Extra Spicy", priceDeltaMinor: 0, sortOrder: 3 },
        ]);
      }

      let addonGroupId = existingModGroups.find((g) => g.name === "Sides & Extras")?.id;
      if (!addonGroupId) {
        const [addonGroup] = await tx
          .insert(modifierGroups)
          .values({
            restaurantId,
            name: "Sides & Extras",
            minSelect: 0,
            maxSelect: 3,
            isRequired: false,
          })
          .returning({ id: modifierGroups.id });
        addonGroupId = addonGroup!.id;

        await tx.insert(modifierOptions).values([
          { restaurantId, groupId: addonGroupId, name: "Extra Mint Chutney", priceDeltaMinor: 3000, sortOrder: 1 },
          { restaurantId, groupId: addonGroupId, name: "Cultured Herb Butter", priceDeltaMinor: 4000, sortOrder: 2 },
          { restaurantId, groupId: addonGroupId, name: "Cooling Cucumber Raita", priceDeltaMinor: 6000, sortOrder: 3 },
        ]);
      }

      // Ensure 7 real catalog dishes matching local photography
      const dishSeeds = [
        {
          slug: "paneer-tikka",
          categorySlug: "tandoori-starters",
          name: "Paneer Tikka",
          description: "Marinated cottage cheese cubes grilled in clay tandoor with charred peppers and mint chutney.",
          priceMinor: 29900,
          imageKey: "/images/paneer-tikka.jpg",
          prepMinutes: 18,
          calories: 420,
          spiceLevel: 2,
          dietaryTags: ["vegetarian", "gluten_free"],
          allergens: ["dairy"],
          isFeatured: true,
          trackInventory: true,
          stockQuantity: 40,
          lowStockThreshold: 5,
          sortOrder: 1,
          spiced: true,
          variants: [
            { name: "Regular (6 pcs)", priceDeltaMinor: 0, isDefault: true, sortOrder: 1 },
            { name: "Sharing Platter (10 pcs)", priceDeltaMinor: 16000, isDefault: false, sortOrder: 2 },
          ],
        },
        {
          slug: "butter-chicken",
          categorySlug: "signature-curries",
          name: "Butter Chicken",
          description: "Charcoal-grilled chicken tikka simmered in velvety tomato, cashew, and kasuri methi makhani gravy.",
          priceMinor: 43000,
          imageKey: "/images/butter-chicken.jpg",
          prepMinutes: 20,
          calories: 590,
          spiceLevel: 2,
          dietaryTags: ["gluten_free"],
          allergens: ["dairy", "tree_nuts"],
          isFeatured: true,
          trackInventory: true,
          stockQuantity: 35,
          lowStockThreshold: 6,
          sortOrder: 2,
          spiced: true,
          variants: [
            { name: "Regular (Boneless)", priceDeltaMinor: 0, isDefault: true, sortOrder: 1 },
            { name: "Family Bowl (700g)", priceDeltaMinor: 24000, isDefault: false, sortOrder: 2 },
          ],
        },
        {
          slug: "dal-makhani",
          categorySlug: "signature-curries",
          name: "Dal Makhani",
          description: "24-hour slow-cooked black lentils finished with cultured butter, cream, and roasted cumin.",
          priceMinor: 34900,
          imageKey: "/images/butter-chicken.jpg",
          prepMinutes: 15,
          calories: 480,
          spiceLevel: 1,
          dietaryTags: ["vegetarian", "gluten_free"],
          allergens: ["dairy"],
          isFeatured: true,
          trackInventory: true,
          stockQuantity: 32,
          lowStockThreshold: 5,
          sortOrder: 3,
          spiced: true,
          variants: [
            { name: "Regular (350g)", priceDeltaMinor: 0, isDefault: true, sortOrder: 1 },
            { name: "Family Bowl (700g)", priceDeltaMinor: 22000, isDefault: false, sortOrder: 2 },
          ],
        },
        {
          slug: "hyderabadi-dum-biryani",
          categorySlug: "biryani-and-rice",
          name: "Hyderabadi Dum Biryani",
          description: "Fragrant saffron basmati rice slow-sealed with marinated chicken, caramelized onions, and cooling raita.",
          priceMinor: 39000,
          imageKey: "/images/dum-biryani.jpg",
          prepMinutes: 22,
          calories: 640,
          spiceLevel: 3,
          dietaryTags: ["gluten_free"],
          allergens: ["dairy"],
          isFeatured: true,
          trackInventory: true,
          stockQuantity: 28,
          lowStockThreshold: 5,
          sortOrder: 4,
          spiced: true,
          variants: [
            { name: "Single Handi", priceDeltaMinor: 0, isDefault: true, sortOrder: 1 },
            { name: "Royal Double Handi", priceDeltaMinor: 26000, isDefault: false, sortOrder: 2 },
          ],
        },
        {
          slug: "butter-garlic-naan",
          categorySlug: "breads-and-sides",
          name: "Butter Garlic Naan (2 pcs)",
          description: "Hand-stretched tandoor flatbread brushed with roasted garlic and cultured herb butter.",
          priceMinor: 12000,
          imageKey: "/images/garlic-naan.jpg",
          prepMinutes: 8,
          calories: 310,
          spiceLevel: 0,
          dietaryTags: ["vegetarian"],
          allergens: ["gluten", "dairy"],
          isFeatured: false,
          trackInventory: true,
          stockQuantity: 60,
          lowStockThreshold: 10,
          sortOrder: 5,
          spiced: false,
          variants: [],
        },
        {
          slug: "alphonso-mango-lassi",
          categorySlug: "drinks-and-desserts",
          name: "Alphonso Mango Lassi",
          description: "Chilled churned yogurt blended with ripe Alphonso mango pulp, saffron, and crushed pistachios.",
          priceMinor: 16000,
          imageKey: "/images/mango-lassi.jpg",
          prepMinutes: 5,
          calories: 240,
          spiceLevel: 0,
          dietaryTags: ["vegetarian", "gluten_free"],
          allergens: ["dairy", "tree_nuts"],
          isFeatured: true,
          trackInventory: true,
          stockQuantity: 25,
          lowStockThreshold: 5,
          sortOrder: 6,
          spiced: false,
          variants: [],
        },
        {
          slug: "warm-gulab-jamun",
          categorySlug: "drinks-and-desserts",
          name: "Warm Gulab Jamun (3 pcs)",
          description: "Golden milk-solid dumplings poached in cardamom-rose sugar syrup with slivered pistachios.",
          priceMinor: 14000,
          imageKey: "/images/gulab-jamun.jpg",
          prepMinutes: 6,
          calories: 330,
          spiceLevel: 0,
          dietaryTags: ["vegetarian"],
          allergens: ["dairy", "gluten", "tree_nuts"],
          isFeatured: false,
          trackInventory: true,
          stockQuantity: 30,
          lowStockThreshold: 5,
          sortOrder: 7,
          spiced: false,
          variants: [],
        },
      ];

      const existingDishes = await tx
        .select()
        .from(dishes)
        .where(and(eq(dishes.restaurantId, restaurantId), isNull(dishes.deletedAt)));
      const existingDishBySlug = new Map(existingDishes.map((d) => [d.slug, d]));

      for (const seedDish of dishSeeds) {
        const categoryId = catIdBySlug.get(seedDish.categorySlug) ?? allCats[0]?.id;
        if (!categoryId) continue;

        const existing = existingDishBySlug.get(seedDish.slug);
        let dishId: string;

        if (existing) {
          dishId = existing.id;
          // Backfill imageKey cleanly if it was unset on the initial seed
          if (!existing.imageKey) {
            await tx
              .update(dishes)
              .set({ imageKey: seedDish.imageKey, updatedAt: new Date() })
              .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.id, existing.id)));
          }
        } else {
          const [insertedDish] = await tx
            .insert(dishes)
            .values({
              restaurantId,
              categoryId,
              name: seedDish.name,
              slug: seedDish.slug,
              description: seedDish.description,
              priceMinor: seedDish.priceMinor,
              imageKey: seedDish.imageKey,
              prepMinutes: seedDish.prepMinutes,
              calories: seedDish.calories,
              spiceLevel: seedDish.spiceLevel,
              dietaryTags: seedDish.dietaryTags,
              allergens: seedDish.allergens,
              isFeatured: seedDish.isFeatured,
              isAvailable: true,
              trackInventory: seedDish.trackInventory,
              sortOrder: seedDish.sortOrder,
            })
            .returning({ id: dishes.id });
          dishId = insertedDish!.id;

          if (seedDish.variants.length > 0) {
            await tx.insert(dishVariants).values(
              seedDish.variants.map((v) => ({
                restaurantId,
                dishId,
                name: v.name,
                priceDeltaMinor: v.priceDeltaMinor,
                isDefault: v.isDefault,
                sortOrder: v.sortOrder,
              }))
            );
          }

          if (seedDish.spiced) {
            await tx
              .insert(dishModifierGroups)
              .values([
                { restaurantId, dishId, modifierGroupId: spiceGroupId, sortOrder: 1 },
                { restaurantId, dishId, modifierGroupId: addonGroupId, sortOrder: 2 },
              ])
              .onConflictDoNothing();
          }
        }

        // Ensure inventory row exists for every tracked dish
        if (seedDish.trackInventory) {
          await tx
            .insert(dishInventory)
            .values({
              dishId,
              restaurantId,
              stockQuantity: seedDish.stockQuantity,
              lowStockThreshold: seedDish.lowStockThreshold,
              autoDisableOnZero: true,
            })
            .onConflictDoNothing();
        }
      }

    await tx
      .insert(diningTables)
      .values([
        { restaurantId, tableNumber: "T-01", label: "Window 1", zone: "Main Hall", capacity: 2, qrToken: "qr_sg_t01_seed_token" },
        { restaurantId, tableNumber: "T-02", label: "Window 2", zone: "Main Hall", capacity: 4, qrToken: "qr_sg_t02_seed_token" },
        { restaurantId, tableNumber: "T-03", label: "Lounge 3", zone: "Main Hall", capacity: 4, qrToken: "qr_sg_t03_seed_token" },
        { restaurantId, tableNumber: "T-04", label: "Courtyard 4", zone: "Patio", capacity: 6, qrToken: "qr_sg_t04_seed_token" },
        { restaurantId, tableNumber: "T-05", label: "Family Booth 5", zone: "Private", capacity: 8, qrToken: "qr_sg_t05_seed_token" },
      ])
      .onConflictDoNothing();

      await tx
        .insert(coupons)
        .values([
          {
            restaurantId,
            code: "WELCOME10",
            description: "10% off on orders above INR 300 (up to INR 150)",
            discountType: "percentage",
            discountValue: 1000,
            minOrderMinor: 30000,
            maxDiscountMinor: 15000,
            maxUsesPerCustomer: 3,
            validFrom: new Date("2026-01-01T00:00:00Z"),
            validUntil: new Date("2028-12-31T23:59:59Z"),
            isActive: true,
          },
          {
            restaurantId,
            code: "FEAST150",
            description: "Flat INR 150 off on orders above INR 800",
            discountType: "fixed_amount",
            discountValue: 15000,
            minOrderMinor: 80000,
            maxDiscountMinor: 15000,
            maxUsesPerCustomer: 5,
            validFrom: new Date("2026-01-01T00:00:00Z"),
            validUntil: new Date("2028-12-31T23:59:59Z"),
            isActive: true,
          },
        ])
        .onConflictDoNothing();
    });
  } finally {
    await adminPool.end();
  }

  return { restaurantId, ownerUserId };
}
