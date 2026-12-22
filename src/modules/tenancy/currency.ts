const COUNTRY_LOCALE_MAP: Record<string, string> = {
  IN: "en-IN",
  US: "en-US",
  GB: "en-GB",
  AE: "en-AE",
  SG: "en-SG",
};

export function formatMoney(
  amountMinor: number,
  currency = "INR",
  countryCode = "IN"
): string {
  const locale = COUNTRY_LOCALE_MAP[countryCode.toUpperCase()] ?? "en-IN";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
}
