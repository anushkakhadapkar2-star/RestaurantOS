import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import {
  categories,
  dishInventory,
  dishes,
  inventoryMovements,
} from "@/db/schema";
import { recordAuditLog } from "@/modules/audit/service";
import { resolveDishImage } from "@/modules/dashboard/food-catalog";
import { ConflictError, NotFoundError } from "@/server/errors";

export interface InventoryItemDTO {
  dishId: string;
  name: string;
  slug: string;
  categoryName: string;
  imageSrc: string;
  priceMinor: number;
  isAvailable: boolean;
  trackInventory: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
  autoDisableOnZero: boolean;
  stockStatus: "in_stock" | "low_stock" | "out_of_stock" | "untracked";
  updatedAtIso: string | null;
}

export interface InventoryMovementDTO {
  id: string;
  dishId: string;
  dishName: string;
  delta: number;
  balanceAfter: number;
  reason: "restock" | "order_deduct" | "order_restore" | "manual_adjust" | "waste";
  referenceOrderId: string | null;
  note: string | null;
  createdAtIso: string;
}

export async function listInventorySnapshot(restaurantId: string): Promise<{
  items: InventoryItemDTO[];
  movements: InventoryMovementDTO[];
}> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const catRows = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(eq(categories.restaurantId, restaurantId));
    const catNameById = new Map(catRows.map((c) => [c.id, c.name]));

    const dishRows = await tx
      .select()
      .from(dishes)
      .where(and(eq(dishes.restaurantId, restaurantId), isNull(dishes.deletedAt)))
      .orderBy(asc(dishes.sortOrder), asc(dishes.name));
    const dishNameById = new Map(dishRows.map((d) => [d.id, d.name]));

    const invRows = await tx
      .select()
      .from(dishInventory)
      .where(eq(dishInventory.restaurantId, restaurantId));
    const invByDish = new Map(invRows.map((i) => [i.dishId, i]));

    const items: InventoryItemDTO[] = dishRows.map((d) => {
      const inv = invByDish.get(d.id);
      const stockQuantity = inv?.stockQuantity ?? 0;
      const lowStockThreshold = inv?.lowStockThreshold ?? 5;
      let stockStatus: InventoryItemDTO["stockStatus"] = "untracked";
      if (d.trackInventory) {
        if (stockQuantity <= 0 || !d.isAvailable) {
          stockStatus = "out_of_stock";
        } else if (stockQuantity <= lowStockThreshold) {
          stockStatus = "low_stock";
        } else {
          stockStatus = "in_stock";
        }
      }

      return {
        dishId: d.id,
        name: d.name,
        slug: d.slug,
        categoryName: catNameById.get(d.categoryId) ?? "Menu",
        imageSrc: resolveDishImage(d.imageKey, d.slug, d.name),
        priceMinor: d.priceMinor,
        isAvailable: d.isAvailable,
        trackInventory: d.trackInventory,
        stockQuantity,
        lowStockThreshold,
        autoDisableOnZero: inv?.autoDisableOnZero ?? true,
        stockStatus,
        updatedAtIso: inv?.updatedAt?.toISOString() ?? d.updatedAt.toISOString(),
      };
    });

    const movementRows = await tx
      .select()
      .from(inventoryMovements)
      .where(eq(inventoryMovements.restaurantId, restaurantId))
      .orderBy(desc(inventoryMovements.createdAt))
      .limit(50);

    const movements: InventoryMovementDTO[] = movementRows.map((m) => ({
      id: m.id,
      dishId: m.dishId,
      dishName: dishNameById.get(m.dishId) ?? "Archived Dish",
      delta: m.delta,
      balanceAfter: m.balanceAfter,
      reason: m.reason,
      referenceOrderId: m.referenceOrderId,
      note: m.note,
      createdAtIso: m.createdAt.toISOString(),
    }));

    return { items, movements };
  });
}

export const adjustStockSchema = z.object({
  dishId: z.string().uuid(),
  mode: z.enum(["set", "delta"]).default("set"),
  quantity: z.coerce.number().int().min(-10_000).max(100_000),
  reason: z.enum(["restock", "manual_adjust", "waste"]).default("manual_adjust"),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
  autoDisableOnZero: z.boolean().optional(),
  trackInventory: z.boolean().optional(),
  note: z.string().trim().max(255).optional(),
});

export async function adjustDishStock(
  restaurantId: string,
  rawInput: unknown,
  actor: { userId: string; role: string }
) {
  const input = adjustStockSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    const lockedDish = await tx.execute<{
      id: string;
      name: string;
      is_available: boolean;
      track_inventory: boolean;
    }>(sql`
      SELECT id, name, is_available, track_inventory
      FROM public.dishes
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND id = ${input.dishId}::pg_catalog.uuid
        AND deleted_at IS NULL
      FOR UPDATE
    `);

    const dishRow = lockedDish.rows[0];
    if (!dishRow) {
      throw new NotFoundError("Dish not found");
    }

    const lockedInv = await tx.execute<{
      stock_quantity: number;
      low_stock_threshold: number;
      auto_disable_on_zero: boolean;
    }>(sql`
      SELECT stock_quantity, low_stock_threshold, auto_disable_on_zero
      FROM public.dish_inventory
      WHERE restaurant_id = ${restaurantId}::pg_catalog.uuid
        AND dish_id = ${input.dishId}::pg_catalog.uuid
      FOR UPDATE
    `);

    const invRow = lockedInv.rows[0];
    const currentQty = invRow?.stock_quantity ?? 0;
    const nextQty = input.mode === "set" ? input.quantity : currentQty + input.quantity;
    if (nextQty < 0) {
      throw new ConflictError(
        `Cannot reduce stock of '${dishRow.name}' below 0 (current: ${currentQty})`
      );
    }

    const delta = nextQty - currentQty;
    const nextThreshold = input.lowStockThreshold ?? invRow?.low_stock_threshold ?? 5;
    const nextAutoDisable = input.autoDisableOnZero ?? invRow?.auto_disable_on_zero ?? true;
    const nextTrack = input.trackInventory ?? true;

    if (invRow) {
      await tx
        .update(dishInventory)
        .set({
          stockQuantity: nextQty,
          lowStockThreshold: nextThreshold,
          autoDisableOnZero: nextAutoDisable,
          updatedAt: new Date(),
        })
        .where(and(eq(dishInventory.restaurantId, restaurantId), eq(dishInventory.dishId, input.dishId)));
    } else {
      await tx.insert(dishInventory).values({
        dishId: input.dishId,
        restaurantId,
        stockQuantity: nextQty,
        lowStockThreshold: nextThreshold,
        autoDisableOnZero: nextAutoDisable,
      });
    }

    let nextAvailable = dishRow.is_available;
    if (nextTrack && nextAutoDisable && nextQty <= 0) {
      nextAvailable = false;
    } else if (nextTrack && nextQty > 0 && (!dishRow.is_available || input.reason === "restock")) {
      nextAvailable = true;
    }

    await tx
      .update(dishes)
      .set({
        trackInventory: nextTrack,
        isAvailable: nextAvailable,
        updatedAt: new Date(),
      })
      .where(and(eq(dishes.restaurantId, restaurantId), eq(dishes.id, input.dishId)));

    if (delta !== 0 || !invRow) {
      await tx.insert(inventoryMovements).values({
        restaurantId,
        dishId: input.dishId,
        delta,
        balanceAfter: nextQty,
        reason: input.reason,
        note: input.note ?? (input.mode === "set" ? `Set stock to ${nextQty}` : `Adjusted by ${delta}`),
        createdBy: actor.userId,
      });
    }

    await recordAuditLog(tx, {
      restaurantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "inventory.stock_adjusted",
      resourceType: "dish_inventory",
      resourceId: input.dishId,
      metadata: {
        dishName: dishRow.name,
        previousQty: currentQty,
        newQty: nextQty,
        delta,
        reason: input.reason,
        isAvailable: nextAvailable,
      },
    });

    return {
      dishId: input.dishId,
      stockQuantity: nextQty,
      lowStockThreshold: nextThreshold,
      autoDisableOnZero: nextAutoDisable,
      isAvailable: nextAvailable,
      trackInventory: nextTrack,
    };
  });
}
