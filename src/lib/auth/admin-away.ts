/**
 * The background auto-lock rule for the admin app — pure logic only.
 *
 * Requirement: when the administrator leaves the app (background, closed, or the
 * Android process is killed) the moment is persisted. Returning **before** the
 * configured limit keeps the session; returning **at exactly the limit or
 * later** requires a fresh sign-in. Active use must never trigger it, so the
 * rule is only evaluated when a *return* is observed.
 *
 * The limit defaults to 5 minutes and is configurable in `.env` with
 * `ADMIN_TIME_OUT` (see `@/lib/admin/admin-timeout`). This module stays pure:
 * callers pass the limit so the boundary is testable to the millisecond.
 *
 * This module holds no timers and no storage: the caller persists `leftAt`
 * (Keystore-backed, mirrored to a non-token localStorage entry so it survives
 * process death) and passes it in. That keeps the boundary testable to the
 * millisecond and impossible to bypass with a JS timer.
 */

/** Default: exactly 5 minutes. `elapsed >= this` requires reauthentication. */
export const DEFAULT_ADMIN_AWAY_LIMIT_MS = 5 * 60_000;
/** Backwards-compatible alias for the default limit. */
export const ADMIN_AWAY_LIMIT_MS = DEFAULT_ADMIN_AWAY_LIMIT_MS;

/**
 * Tolerated clock skew before a "timestamp in the future" is treated as an
 * anomaly. Beyond this the app fails safe and asks for a new sign-in.
 */
export const ADMIN_AWAY_CLOCK_SKEW_MS = 60_000;

export type AdminGateState = "authenticated" | "reauth-required" | "anonymous";

export type AdminGateInput = {
  /** Whether a session token is stored locally. */
  hasToken: boolean;
  /** Oldest known moment the app left the foreground, or null if never left. */
  leftAt: number | null;
  now: number;
  /** Configured auto-lock duration; defaults to 5 minutes. */
  limitMs?: number;
};

/** Ignores nonsense values so a bad configuration can never disable the lock. */
function normaliseLimitMs(limitMs: number | undefined): number {
  return Number.isFinite(limitMs) && (limitMs as number) > 0
    ? (limitMs as number)
    : DEFAULT_ADMIN_AWAY_LIMIT_MS;
}

/**
 * True when the time away must force a fresh login.
 *
 * - no recorded background moment  -> false (the app never left the foreground)
 * - elapsed >= the configured limit -> true (exactly the limit included)
 * - elapsed < the configured limit  -> false
 * - `leftAt` far in the future     -> true (clock manipulation / corruption)
 */
export function reauthRequiredAfterAway(
  leftAt: number | null,
  now: number,
  limitMs: number = DEFAULT_ADMIN_AWAY_LIMIT_MS,
): boolean {
  if (leftAt === null || !Number.isFinite(leftAt)) return false;
  const elapsed = now - leftAt;
  if (elapsed < 0) return -elapsed > ADMIN_AWAY_CLOCK_SKEW_MS;
  return elapsed >= normaliseLimitMs(limitMs);
}

/** Milliseconds left before returning would require a new login (0 when due). */
export function remainingBeforeReauth(
  leftAt: number | null,
  now: number,
  limitMs: number = DEFAULT_ADMIN_AWAY_LIMIT_MS,
): number {
  const limit = normaliseLimitMs(limitMs);
  if (leftAt === null || !Number.isFinite(leftAt)) return limit;
  return Math.max(0, limit - (now - leftAt));
}

/**
 * Combines the persisted copies of the background moment (Keystore + mirror).
 * The OLDEST value wins, which is the conservative choice: a partially written
 * or tampered newer value can never extend the session.
 */
export function mergeAwayTimestamps(...values: Array<number | null | undefined>): number | null {
  let oldest: number | null = null;
  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    if (oldest === null || value < oldest) oldest = value;
  }
  return oldest;
}

/**
 * What the app may show right now.
 * - no token                          -> anonymous (login screen)
 * - token + limit away or longer      -> reauth-required (clear state, login)
 * - token + under the limit           -> authenticated (resume)
 */
export function evaluateAdminGate(input: AdminGateInput): AdminGateState {
  if (!input.hasToken) return "anonymous";
  return reauthRequiredAfterAway(input.leftAt, input.now, input.limitMs)
    ? "reauth-required"
    : "authenticated";
}
