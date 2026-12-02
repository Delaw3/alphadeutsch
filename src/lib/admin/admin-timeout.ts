/**
 * Background auto-lock duration for the admin app.
 *
 * `ADMIN_TIME_OUT` (minutes) lives in `.env`. `next.config.ts` exposes it to the
 * client bundle as `NEXT_PUBLIC_ADMIN_TIME_OUT`, because the admin app is a
 * static export and cannot read server environment variables at runtime.
 * Changing the value therefore requires rebuilding (or re-running the dev
 * server for) the admin app.
 *
 * This is deliberately separate from `ADMIN_SESSION_TTL_HOURS`: that is the
 * absolute server-side session lifetime, while this is the client-enforced
 * "away for too long" lock. Keep the default in sync with
 * `DEFAULT_ADMIN_AWAY_LIMIT_MS` in `@/lib/auth/admin-away`.
 */

export const ADMIN_TIME_OUT_ENV = "ADMIN_TIME_OUT";
export const DEFAULT_ADMIN_TIME_OUT_MINUTES = 5;
export const MIN_ADMIN_TIME_OUT_MINUTES = 1;
export const MAX_ADMIN_TIME_OUT_MINUTES = 24 * 60;

/** Reads a plain minute count from ADMIN_TIME_OUT; invalid values use the default. */
export function parseAdminTimeOutMinutes(raw: string | null | undefined): number {
  const value = raw?.trim();
  if (!value) return DEFAULT_ADMIN_TIME_OUT_MINUTES;
  const minutes = Number(value);
  if (
    !Number.isFinite(minutes) ||
    minutes < MIN_ADMIN_TIME_OUT_MINUTES ||
    minutes > MAX_ADMIN_TIME_OUT_MINUTES
  ) {
    return DEFAULT_ADMIN_TIME_OUT_MINUTES;
  }
  return Math.round(minutes);
}

/** Reads the build-time value injected by next.config.ts. */
export function readAdminTimeOutMinutes(): number {
  return parseAdminTimeOutMinutes(process.env.NEXT_PUBLIC_ADMIN_TIME_OUT);
}

export const ADMIN_TIME_OUT_MINUTES = readAdminTimeOutMinutes();
export const ADMIN_TIME_OUT_MS = ADMIN_TIME_OUT_MINUTES * 60_000;

/** "5 minutes" / "1 hour 30 minutes" — used by the notices and helper copy. */
export function adminTimeOutLabel(minutes = ADMIN_TIME_OUT_MINUTES): string {
  if (minutes < 60) return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = hours === 1 ? "1 hour" : `${hours} hours`;
  if (rest === 0) return hourLabel;
  return `${hourLabel} ${rest} minute${rest === 1 ? "" : "s"}`;
}
