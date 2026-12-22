import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import { diningTables, operatingHours, restaurantSettings, restaurants } from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { invalidateTenantCache } from "@/modules/tenancy/tenant-context";

export async function getAdminSettingsData(restaurantId: string) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);
    const [settings] = await tx
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, restaurantId))
      .limit(1);
    const hours = await tx
      .select()
      .from(operatingHours)
      .where(eq(operatingHours.restaurantId, restaurantId))
      .orderBy(asc(operatingHours.dayOfWeek), asc(operatingHours.sortOrder));
    const tables = await tx
      .select()
      .from(diningTables)
      .where(eq(diningTables.restaurantId, restaurantId))
      .orderBy(asc(diningTables.tableNumber));

    return { restaurant, settings, operatingHours: hours, tables };
  });
}

export const updateSettingsSchema = z.object({
  restaurant: z
    .object({
      name: z.string().trim().min(2).max(160).optional(),
      description: z.string().trim().max(1000).nullable().optional(),
      phone: z.string().trim().max(32).nullable().optional(),
      email: z.string().trim().email().max(255).nullable().optional(),
      addressLine1: z.string().trim().max(255).nullable().optional(),
      city: z.string().trim().max(100).nullable().optional(),
      state: z.string().trim().max(100).nullable().optional(),
      postalCode: z.string().trim().max(32).nullable().optional(),
    })
    .optional(),
  settings: z
    .object({
      taxRateBps: z.coerce.number().int().min(0).max(5000).optional(),
      taxInclusive: z.boolean().optional(),
      serviceChargeBps: z.coerce.number().int().min(0).max(3000).optional(),
      deliveryFeeMinor: z.coerce.number().int().min(0).max(1_000_000).optional(),
      minDeliveryOrderMinor: z.coerce.number().int().min(0).max(1_000_000).optional(),
      freeDeliveryThresholdMinor: z.coerce.number().int().min(0).nullable().optional(),
      estimatedPrepMinutes: z.coerce.number().int().min(5).max(180).optional(),
      acceptingOrders: z.boolean().optional(),
      kitchenBusyMode: z.boolean().optional(),
      busyExtraMinutes: z.coerce.number().int().min(0).max(120).optional(),
      autoAcceptOrders: z.boolean().optional(),
      allowGuestCheckout: z.boolean().optional(),
      customerCancelGraceSeconds: z.coerce.number().int().min(0).max(3600).optional(),
      enabledOrderTypes: z
        .array(z.enum(["dine_in", "takeaway", "delivery"]))
        .min(1)
        .optional(),
    })
    .optional(),
  operatingHours: z
    .array(
      z.object({
        dayOfWeek: z.coerce.number().int().min(0).max(6),
        openTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
        closeTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
        isClosed: z.boolean(),
      })
    )
    .optional(),
});

export async function updateRestaurantSettings(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = updateSettingsSchema.parse(rawInput);

  const result = await withTenantTransaction(restaurantId, async (tx) => {
    if (input.restaurant) {
      await tx
        .update(restaurants)
        .set({
          ...input.restaurant,
          updatedAt: new Date(),
        })
        .where(eq(restaurants.id, restaurantId));
    }

    if (input.settings) {
      await tx
        .update(restaurantSettings)
        .set({
          ...input.settings,
          updatedAt: new Date(),
        })
        .where(eq(restaurantSettings.restaurantId, restaurantId));
    }

    if (input.operatingHours) {
      await tx
        .delete(operatingHours)
        .where(eq(operatingHours.restaurantId, restaurantId));
      await tx.insert(operatingHours).values(
        input.operatingHours.map((slot, idx) => ({
          restaurantId,
          dayOfWeek: slot.dayOfWeek,
          openTime: slot.openTime.length === 5 ? `${slot.openTime}:00` : slot.openTime,
          closeTime: slot.closeTime.length === 5 ? `${slot.closeTime}:00` : slot.closeTime,
          isClosed: slot.isClosed,
          sortOrder: idx,
        }))
      );
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "settings.updated",
      resourceType: "restaurant_settings",
      resourceId: restaurantId,
      metadata: {
        updatedRestaurant: Boolean(input.restaurant),
        updatedSettings: Boolean(input.settings),
        updatedHours: Boolean(input.operatingHours),
      },
    });

    const [rest] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantId))
      .limit(1);
    const [settings] = await tx
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.restaurantId, restaurantId))
      .limit(1);
    const hours = await tx
      .select()
      .from(operatingHours)
      .where(and(eq(operatingHours.restaurantId, restaurantId)));

    return { restaurant: rest, settings, operatingHours: hours };
  });

  invalidateTenantCache();
  return result;
}

export const updateAdminSettings = updateRestaurantSettings;
