const DEFAULT_TIMEZONE = "Asia/Kolkata";

function extractParts(isoString: string, timeZone = DEFAULT_TIMEZONE) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return map;
}

/**
 * Deterministic SSR-safe date + time formatting (`14 Dec 2026, 10:31 AM`) that renders
 * identically in Node SSR and browser hydration across locales.
 */
export function formatDateTime(isoString: string, timeZone = DEFAULT_TIMEZONE): string {
  const p = extractParts(isoString, timeZone);
  if (!p) return "";
  const ampm = (p.dayPeriod ?? "AM").toUpperCase();
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${ampm}`;
}

/**
 * Deterministic SSR-safe time-only formatting (`10:31 AM`).
 */
export function formatTimeOnly(isoString: string, timeZone = DEFAULT_TIMEZONE): string {
  const p = extractParts(isoString, timeZone);
  if (!p) return "";
  const ampm = (p.dayPeriod ?? "AM").toUpperCase();
  return `${p.hour}:${p.minute} ${ampm}`;
}
