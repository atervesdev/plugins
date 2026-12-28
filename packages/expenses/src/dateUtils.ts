import { getAtervesSdk, type DateFormatPreference, type Locale } from "@aterves/plugin-sdk";

const sdk = getAtervesSdk();

export function getCurrentMonth(city: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: sdk.formatting.timeZoneForCity(city),
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(ym: string, locale: Locale, city: string): string {
  if (ym === "all") return "All Time";
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString(locale === "ja" ? "ja-JP" : "en-US", {
    year: "numeric",
    month: "short",
    timeZone: sdk.formatting.timeZoneForCity(city),
  });
}

export function formatEntryDate(raw: string, locale: Locale, format: DateFormatPreference): string {
  const [year, month, day] = raw.split("-").map(Number);
  if (!year || !month || !day) return raw;
  if (format === "system") {
    return new Intl.DateTimeFormat(locale === "ja" ? "ja-JP" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(year, month - 1, day));
  }
  if (format === "ymd") {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return format === "mdy"
    ? `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`
    : `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}
