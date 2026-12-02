/**
 * Formatting helpers shared by admin screens.
 * Pure functions — no DOM, no storage — so every figure is rendered the same way.
 */

/** Naira with no decimals (course fees are whole amounts). */
export const naira = (value: number): string =>
  `₦${Math.round(value).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

/** Thousands separators, matching the app locale. */
export const count = (value: number): string => value.toLocaleString("en-NG");

/** "17 Nov" — short, locale-stable date for lists. */
export const shortDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "17 Nov 2026" for a calendar-only YYYY-MM-DD value (no timezone shift). */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = MONTHS[Number(match[2]) - 1] ?? match[2];
  return `${match[3]} ${month} ${match[1]}`;
}

/** "17 Nov 2026, 23:47" style date for profile metadata. */
export function formatLongDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** "EA" for "Ezeani Henry" — avatar text. */
export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";

/** "11h 50m" / "47m" / "expired" — remaining absolute session lifetime. */
export function sessionLeft(expiresAt: number | null, now: number): string {
  if (!expiresAt) return "—";
  const ms = expiresAt - now;
  if (ms <= 0) return "expired";
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** "27 Nov 2026, 23:47" — absolute session end. */
export const sessionEndsAt = (expiresAt: number | null): string =>
  expiresAt
    ? new Date(expiresAt).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
