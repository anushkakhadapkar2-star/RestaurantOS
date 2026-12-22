import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db";
import { customerAddresses, customerProfiles, user } from "@/db/schema";
import { NotFoundError } from "@/server/errors";

export interface CustomerAddressDTO {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string | null;
  postalCode: string;
  deliveryNotes: string | null;
  isDefault: boolean;
}

export interface CustomerAccountDTO {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  profile: {
    id: string;
    totalOrders: number;
    totalSpentMinor: number;
  } | null;
  addresses: CustomerAddressDTO[];
}

export async function getCustomerAccount(
  restaurantId: string,
  userId: string
): Promise<CustomerAccountDTO> {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [u] = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);

    if (!u) throw new NotFoundError("Account not found");

    const [profile] = await tx
      .select()
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.restaurantId, restaurantId),
          eq(customerProfiles.userId, userId)
        )
      )
      .limit(1);

    const addresses = profile
      ? await tx
          .select()
          .from(customerAddresses)
          .where(
            and(
              eq(customerAddresses.restaurantId, restaurantId),
              eq(customerAddresses.customerProfileId, profile.id)
            )
          )
          .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.createdAt))
      : [];

    return {
      user: u,
      profile: profile
        ? {
            id: profile.id,
            totalOrders: profile.totalOrders,
            totalSpentMinor: profile.totalSpentMinor,
          }
        : null,
      addresses: addresses.map((a) => ({
        id: a.id,
        label: a.label,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        state: a.state,
        postalCode: a.postalCode,
        deliveryNotes: a.deliveryNotes,
        isDefault: a.isDefault,
      })),
    };
  });
}

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(32).nullable().optional(),
});

export async function updateCustomerProfile(
  restaurantId: string,
  userId: string,
  rawInput: unknown
) {
  const input = updateProfileSchema.parse(rawInput);
  return withTenantTransaction(restaurantId, async (tx) => {
    const [updatedUser] = await tx
      .update(user)
      .set({
        name: input.name,
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        updatedAt: new Date(),
      })
      .where(eq(user.id, userId))
      .returning({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
      });

    if (!updatedUser) throw new NotFoundError("Account not found");

    await tx
      .update(customerProfiles)
      .set({
        name: input.name,
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(customerProfiles.restaurantId, restaurantId),
          eq(customerProfiles.userId, userId)
        )
      );

    return updatedUser;
  });
}

export const addressInputSchema = z.object({
  label: z.string().trim().min(1).max(60).default("Home"),
  line1: z.string().trim().min(4).max(255),
  line2: z.string().trim().max(255).nullable().optional(),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).nullable().optional(),
  postalCode: z.string().trim().min(4).max(32),
  deliveryNotes: z.string().trim().max(300).nullable().optional(),
  isDefault: z.boolean().default(false),
});

export async function addCustomerAddress(
  restaurantId: string,
  userId: string,
  rawInput: unknown
) {
  const input = addressInputSchema.parse(rawInput);

  return withTenantTransaction(restaurantId, async (tx) => {
    let [profile] = await tx
      .select()
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.restaurantId, restaurantId),
          eq(customerProfiles.userId, userId)
        )
      )
      .limit(1);

    if (!profile) {
      const [u] = await tx
        .select({ name: user.name, email: user.email, phone: user.phone })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1);
      if (!u) throw new NotFoundError("User not found");

      const [created] = await tx
        .insert(customerProfiles)
        .values({
          restaurantId,
          userId,
          name: u.name,
          email: u.email,
          phone: u.phone,
        })
        .returning();
      profile = created!;
    }

    if (input.isDefault) {
      await tx
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(
          and(
            eq(customerAddresses.restaurantId, restaurantId),
            eq(customerAddresses.customerProfileId, profile.id)
          )
        );
    }

    const [createdAddr] = await tx
      .insert(customerAddresses)
      .values({
        restaurantId,
        customerProfileId: profile.id,
        label: input.label,
        line1: input.line1,
        line2: input.line2 ?? null,
        city: input.city,
        state: input.state ?? null,
        postalCode: input.postalCode,
        deliveryNotes: input.deliveryNotes ?? null,
        isDefault: input.isDefault,
      })
      .returning();

    return createdAddr!;
  });
}

export async function deleteCustomerAddress(
  restaurantId: string,
  userId: string,
  addressId: string
) {
  return withTenantTransaction(restaurantId, async (tx) => {
    const [profile] = await tx
      .select({ id: customerProfiles.id })
      .from(customerProfiles)
      .where(
        and(
          eq(customerProfiles.restaurantId, restaurantId),
          eq(customerProfiles.userId, userId)
        )
      )
      .limit(1);

    if (!profile) throw new NotFoundError("Profile not found");

    const deleted = await tx
      .delete(customerAddresses)
      .where(
        and(
          eq(customerAddresses.restaurantId, restaurantId),
          eq(customerAddresses.customerProfileId, profile.id),
          eq(customerAddresses.id, addressId)
        )
      )
      .returning({ id: customerAddresses.id });

    if (!deleted[0]) throw new NotFoundError("Address not found");
    return deleted[0];
  });
}
