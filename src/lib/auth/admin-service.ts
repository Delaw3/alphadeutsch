import "server-only";

import {
  AuthError,
  invalidCredentials,
  normalizeEmail,
  unauthorized,
} from "./auth-errors";
import {
  createAdminSession,
  requireAdminSessionToken,
  revokeAdminSession,
  type AdminSessionStore,
} from "./admin-sessions";
import { verifyLegacyPassword } from "./legacy-md5";
import type { AdminAccount, AdminRole, AdminStore } from "./mysql-admins";
import { dummyPasswordCompare, hashPassword, verifyPassword } from "./passwords";
import { MemoryRateLimiter, RATE_LIMITS } from "./rate-limit";

/**
 * Administrator authentication for the separate mobile admin application.
 *
 * Invariants (each one is covered by tests):
 *   * Who is an administrator comes from `stud2022` on every request
 *     (`adminlevel='Yes'`, `status='Active'`); nothing is taken from the client.
 *   * A bcrypt hash in `admin_credentials` always wins. Once it exists the legacy
 *     hash is never consulted, so a wrong bcrypt password cannot fall back.
 *   * The legacy hash is only verified when `ADMIN_LEGACY_MD5_LAYOUT` has been
 *     confirmed; otherwise the flow fails closed with `admin-migration-disabled`.
 *   * `stud2022` is never written to. Only `admin_credentials` +
 *     `admin_sessions` receive writes, and only after a successful password check.
 *   * Student authentication (`AuthService`) is untouched by this module.
 */

export const ADMIN_MAX_FAILED_LOGINS = 5;
export const ADMIN_LOCKOUT_DURATION_MS = 15 * 60_000;
/** Touch `last_seen_at` at most once a minute (observability only). */
const ADMIN_TOUCH_INTERVAL_MS = 60_000;

export type PublicAdmin = {
  id: number;
  name: string;
  email: string;
  role: AdminRole;
};

export type AdminSigninResult = {
  sessionToken: string;
  admin: PublicAdmin;
  expiresAt: number;
};

export type AdminSessionResult = {
  admin: PublicAdmin;
  expiresAt: number;
};

export type AdminServiceDeps = {
  admins: AdminStore;
  sessions: AdminSessionStore;
  /** bcrypt cost; production uses the shared default (12). */
  passwordCost?: number;
  sessionTtlMs?: number;
  /** Read the confirmed legacy formula from here (tests inject their own env). */
  legacyEnv?: NodeJS.ProcessEnv;
  now?: () => number;
};

function toPublicAdmin(admin: AdminAccount): PublicAdmin {
  return { id: admin.id, name: admin.name, email: admin.email, role: admin.role };
}

/** No confirmed legacy formula yet: refuse cleanly, never guess a password. */
function migrationDisabled(): AuthError {
  return new AuthError(
    "admin-migration-disabled",
    503,
    "Administrator sign-in is not enabled yet. Please contact the platform owner.",
  );
}

function accountLocked(): AuthError {
  return new AuthError("account-locked", 423, "Too many attempts. Please try again later.");
}

export class AdminService {
  private readonly signinLimiter: MemoryRateLimiter;
  private readonly emailLimiter: MemoryRateLimiter;
  private readonly now: () => number;

  constructor(private readonly deps: AdminServiceDeps) {
    this.signinLimiter = new MemoryRateLimiter(
      RATE_LIMITS.adminSignin.limit,
      RATE_LIMITS.adminSignin.windowMs,
    );
    this.emailLimiter = new MemoryRateLimiter(
      RATE_LIMITS.adminEmail.limit,
      RATE_LIMITS.adminEmail.windowMs,
    );
    this.now = deps.now ?? (() => Date.now());
  }

  /** Records one failed attempt and applies the lockout after five. */
  private async recordFailure(admin: AdminAccount, failedLogins: number): Promise<void> {
    const next = failedLogins + 1;
    const lockedUntil = next >= ADMIN_MAX_FAILED_LOGINS ? this.now() + ADMIN_LOCKOUT_DURATION_MS : null;
    await this.deps.admins.recordFailedLogin(admin.id, next, lockedUntil);
  }

  private async issueSession(
    admin: AdminAccount,
    input: { clientIp?: string | null; userAgent?: string | null },
  ): Promise<AdminSigninResult> {
    const { record, token } = await createAdminSession(this.deps.sessions, {
      adminId: admin.id,
      requestIp: input.clientIp ?? null,
      userAgent: input.userAgent ?? null,
      now: this.now(),
      ttlMs: this.deps.sessionTtlMs,
    });
    return { sessionToken: token, admin: toPublicAdmin(admin), expiresAt: record.expiresAt };
  }

  /** Counter resets are not security-critical: a failure must not block a verified login. */
  private async clearFailures(adminId: number): Promise<void> {
    try {
      await this.deps.admins.clearFailures(adminId);
    } catch {
      /* ignore: the password was already verified against the stored hash */
    }
  }

  /**
   * Administrator login.
   *
   * 1. rate limits (per IP, then per e-mail),
   * 2. administrator resolved from `stud2022` (adminlevel='Yes', status='Active'),
   * 3. bcrypt when a migrated hash exists — the legacy hash is then ignored,
   * 4. otherwise the legacy hash decides, and on success a bcrypt hash is stored
   *    with a compare-and-swap so concurrent first logins cannot overwrite it.
   *
   * No plaintext password and no hash ever leaves this method.
   */
  async signin(input: {
    email: unknown;
    password: unknown;
    clientIp?: string | null;
    userAgent?: string | null;
  }): Promise<AdminSigninResult> {
    const ip = input.clientIp?.trim() || "unknown";
    if (!this.signinLimiter.check(`admin-signin:${ip}`).allowed) {
      throw new AuthError("rate-limited", 429, "Too many attempts. Please try again later.");
    }

    const email = normalizeEmail(input.email);
    const password = typeof input.password === "string" ? input.password : "";
    if (!email || password.length === 0) {
      await dummyPasswordCompare();
      throw invalidCredentials();
    }
    if (!this.emailLimiter.check(`admin-signin:${email}`).allowed) {
      throw new AuthError("rate-limited", 429, "Too many attempts. Please try again later.");
    }

    const admin = await this.deps.admins.findByEmail(email);
    if (!admin) {
      await dummyPasswordCompare();
      throw invalidCredentials();
    }

    await this.deps.admins.ensureCredentialsRow(admin.id);
    const credentials = await this.deps.admins.readCredentials(admin.id);
    if (!credentials) throw new AuthError("store-error", 500, "Account service is unavailable.");

    const now = this.now();
    if (credentials.lockedUntil !== null && credentials.lockedUntil > now) throw accountLocked();

    // ---- migrated bcrypt hash exists: the only accepted credential ---------
    if (credentials.passwordHash) {
      const matches = await verifyPassword(password, credentials.passwordHash);
      if (!matches) {
        await this.recordFailure(admin, credentials.failedLogins);
        throw invalidCredentials();
      }
      await this.clearFailures(admin.id);
      return this.issueSession(admin, input);
    }

    // ---- first mobile login: progressive legacy -> bcrypt migration --------
    const outcome = verifyLegacyPassword(password, admin.legacyHash, this.deps.legacyEnv);
    if (outcome.status === "disabled") throw migrationDisabled();
    if (outcome.status !== "match") {
      await this.recordFailure(admin, credentials.failedLogins);
      throw invalidCredentials();
    }

    const bcryptHash = await hashPassword(password, this.deps.passwordCost);
    const migrated = await this.deps.admins.saveMigratedHash(admin.id, bcryptHash, now);
    if (!migrated) {
      // A concurrent first login stored its hash first. Re-verify against the
      // winner instead of assuming the race was harmless.
      const winner = await this.deps.admins.readCredentials(admin.id);
      if (!winner?.passwordHash || !(await verifyPassword(password, winner.passwordHash))) {
        throw invalidCredentials();
      }
    }
    await this.clearFailures(admin.id);
    return this.issueSession(admin, input);
  }

  /**
   * Validates a token and re-derives the administrator from the database.
   * A revoked, expired, unknown token or an admin who is no longer eligible
   * (`adminlevel`/`status` changed) gets 401 — never a cached identity.
   */
  async session(token: string | null | undefined): Promise<AdminSessionResult> {
    const valid = await requireAdminSessionToken(this.deps.sessions, token, this.now());
    const admin = await this.deps.admins.findById(valid.adminId);
    if (!admin) {
      // Not an eligible administrator any more: drop the now-useless session.
      await this.deps.sessions.revokeByTokenHash(valid.record.tokenHash).catch(() => false);
      throw unauthorized("Administrator sign-in required.");
    }
    if (this.now() - valid.record.lastSeenAt >= ADMIN_TOUCH_INTERVAL_MS) {
      await this.deps.sessions.touch(valid.record.id, this.now()).catch(() => {});
    }
    return { admin: toPublicAdmin(admin), expiresAt: valid.record.expiresAt };
  }

  /**
   * Revokes exactly the presented token. Other administrators' sessions and all
   * student sessions are untouched. Store failures propagate (no false success).
   */
  async signout(token: string | null | undefined): Promise<{ signedOut: boolean }> {
    const revoked = await revokeAdminSession(this.deps.sessions, token);
    return { signedOut: revoked };
  }
}
