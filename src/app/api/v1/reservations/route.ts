import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getAppDb } from "@/db";
import { getAppSurface } from "@/lib/surface";
import { resolveTenantContext } from "@/modules/tenancy/tenant-context";

export function calculateReservationDeposit(guestCount: number): {
  tier: string;
  label: string;
  perGuestMinor: number;
  amountMinor: number;
  cancellationWindow: string;
} {
  if (guestCount <= 2) {
    return {
      tier: "small_table",
      label: "Small Table (1–2 guests)",
      perGuestMinor: 10000,
      amountMinor: 20000, // ₹200 flat
      cancellationWindow: "4 hours",
    };
  }
  if (guestCount <= 4) {
    return {
      tier: "family_table",
      label: "Family Table (3–4 guests)",
      perGuestMinor: 10000,
      amountMinor: 40000, // ₹400 flat
      cancellationWindow: "4 hours",
    };
  }
  if (guestCount <= 8) {
    return {
      tier: "group_table",
      label: "Group Table (5–8 guests)",
      perGuestMinor: 10000,
      amountMinor: guestCount * 10000, // ₹100/guest
      cancellationWindow: "6 hours",
    };
  }
  return {
    tier: "large_party",
    label: "Large Party (9+ guests)",
    perGuestMinor: 15000,
    amountMinor: guestCount * 15000, // ₹150/guest
    cancellationWindow: "24 hours",
  };
}

const reservationSchema = z.object({
  guestCount: z.number().int().min(1).max(20),
  reservationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date."),
  reservationTime: z.string().regex(/^\d{2}:\d{2}$/, "Pick a valid time slot."),
  guestName: z.string().trim().min(2, "Enter your full name.").max(120),
  guestEmail: z.string().trim().email("Enter a valid email address.").max(160),
  guestPhone: z.string().trim().min(7, "Enter a valid phone number.").max(30),
  notes: z.string().trim().max(400).optional(),
  paymentMethod: z.enum(["upi", "card", "pay_at_venue"]).default("upi"),
});

export async function POST(req: Request) {
  if (getAppSurface() === "admin") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = reservationSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || "Invalid reservation details.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  try {
    const tenant = await resolveTenantContext({ host: req.headers.get("host") });
    const bookingRef = `AK-${randomInt(1000, 9999)}`;
    const d = parsed.data;
    const deposit = calculateReservationDeposit(d.guestCount);
    const paymentStatus = d.paymentMethod === "pay_at_venue" ? "due_at_venue" : "paid_advance";
    const db = getAppDb();

    await db.execute(
      sql`INSERT INTO table_reservations (
            restaurant_id, booking_ref, guest_count, reservation_date,
            reservation_time, guest_name, guest_email, guest_phone, notes, status,
            deposit_amount_minor, deposit_tier, payment_method, payment_status
          ) VALUES (
            ${tenant.restaurantId}::uuid, ${bookingRef}, ${d.guestCount}, ${d.reservationDate},
            ${d.reservationTime}, ${d.guestName}, ${d.guestEmail}, ${d.guestPhone}, ${d.notes ?? null}, 'confirmed',
            ${deposit.amountMinor}, ${deposit.tier}, ${d.paymentMethod}, ${paymentStatus}
          )`
    );

    return NextResponse.json(
      {
        reservation: {
          bookingRef,
          guestCount: d.guestCount,
          reservationDate: d.reservationDate,
          reservationTime: d.reservationTime,
          guestName: d.guestName,
          guestEmail: d.guestEmail,
          guestPhone: d.guestPhone,
          notes: d.notes ?? null,
          status: "confirmed",
          depositAmountMinor: deposit.amountMinor,
          depositTier: deposit.label,
          paymentMethod: d.paymentMethod,
          paymentStatus,
          cancellationWindow: deposit.cancellationWindow,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/v1/reservations]", err);
    return NextResponse.json(
      { error: "Could not save your reservation right now. Please try again." },
      { status: 500 }
    );
  }
}
