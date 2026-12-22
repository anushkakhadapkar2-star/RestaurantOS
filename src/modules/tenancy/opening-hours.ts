export interface OperatingHourSlot {
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  openTime: string;  // "HH:MM" or "HH:MM:SS"
  closeTime: string; // "HH:MM" or "HH:MM:SS"
  isClosed: boolean;
}

export interface OperatingHourOverrideSlot {
  overrideDate: string; // "YYYY-MM-DD"
  isClosed: boolean;
  openTime: string | null;
  closeTime: string | null;
}

interface LocalDateTimeParts {
  dateStr: string;      // YYYY-MM-DD
  prevDateStr: string;  // YYYY-MM-DD (yesterday in restaurant local calendar)
  dayOfWeek: number;    // 0..6
  prevDayOfWeek: number;
  minutesSinceMidnight: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.split(":");
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  return h * 60 + m;
}

function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getLocalDateTimeParts(date: Date, timeZone: string): LocalDateTimeParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const partMap: Record<string, string> = {};
  for (const p of formatter.formatToParts(date)) {
    if (p.type !== "literal") partMap[p.type] = p.value;
  }

  const year = Number(partMap.year);
  const month = Number(partMap.month);
  const day = Number(partMap.day);
  const hour = Number(partMap.hour === "24" ? "0" : partMap.hour);
  const minute = Number(partMap.minute);
  const dayOfWeek = WEEKDAY_MAP[partMap.weekday ?? "Sun"] ?? 0;

  // Compute yesterday's calendar date cleanly in UTC from the resolved Y-M-D
  const utcDay = new Date(Date.UTC(year, month - 1, day));
  const prevUtcDay = new Date(utcDay.getTime() - 86_400_000);

  return {
    dateStr: formatYmd(year, month, day),
    prevDateStr: formatYmd(
      prevUtcDay.getUTCFullYear(),
      prevUtcDay.getUTCMonth() + 1,
      prevUtcDay.getUTCDate()
    ),
    dayOfWeek,
    prevDayOfWeek: (dayOfWeek + 6) % 7,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

function getEffectiveSlotsForDate(
  dateStr: string,
  dayOfWeek: number,
  weeklyHours: OperatingHourSlot[],
  overrides: OperatingHourOverrideSlot[]
): Array<{ openMin: number; closeMin: number }> {
  const override = overrides.find((o) => o.overrideDate === dateStr);
  if (override) {
    if (override.isClosed || !override.openTime || !override.closeTime) {
      return [];
    }
    return [
      {
        openMin: parseTimeToMinutes(override.openTime),
        closeMin: parseTimeToMinutes(override.closeTime),
      },
    ];
  }

  return weeklyHours
    .filter((h) => h.dayOfWeek === dayOfWeek && !h.isClosed)
    .map((h) => ({
      openMin: parseTimeToMinutes(h.openTime),
      closeMin: parseTimeToMinutes(h.closeTime),
    }));
}

/**
 * Evaluates whether a restaurant is currently open in its configured IANA timezone,
 * checking holiday overrides first, then regular split shifts and overnight rollovers.
 */
export function isRestaurantOpenAt(
  weeklyHours: OperatingHourSlot[],
  overrides: OperatingHourOverrideSlot[],
  timeZone: string,
  at: Date = new Date()
): boolean {
  const local = getLocalDateTimeParts(at, timeZone);

  // 1. Check today's regular/override windows
  const todaySlots = getEffectiveSlotsForDate(
    local.dateStr,
    local.dayOfWeek,
    weeklyHours,
    overrides
  );
  for (const slot of todaySlots) {
    if (slot.closeMin > slot.openMin) {
      if (
        local.minutesSinceMidnight >= slot.openMin &&
        local.minutesSinceMidnight < slot.closeMin
      ) {
        return true;
      }
    } else if (slot.closeMin < slot.openMin) {
      // Overnight shift started today (e.g., 18:00 -> 02:00)
      if (local.minutesSinceMidnight >= slot.openMin) {
        return true;
      }
    }
  }

  // 2. Check yesterday's overnight shift spilling past midnight into today
  const prevSlots = getEffectiveSlotsForDate(
    local.prevDateStr,
    local.prevDayOfWeek,
    weeklyHours,
    overrides
  );
  for (const slot of prevSlots) {
    if (slot.closeMin < slot.openMin && local.minutesSinceMidnight < slot.closeMin) {
      return true;
    }
  }

  return false;
}
