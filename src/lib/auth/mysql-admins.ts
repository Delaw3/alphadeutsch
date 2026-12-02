import "server-only";

import type { RowDataPacket } from "mysql2/promise";

import { AuthError } from "./auth-errors";

/**
 * Administrator identity + credential repository (mobile admin app).
 *
 * Source of truth for WHO is an administrator is the legacy `stud2022` table:
 *   adminlevel = 'Yes' AND status = 'Active'
 *     `super` = '1' -> super-admin
 *     `super` = '0' -> admin
 *
 * The legacy hash (`killer`) is only ever SELECTed here. It is returned to the
 * service for verification and is never exposed by an API response or a log.
 *
 * The bcrypt hash created by the progressive migration lives in
 * `admin_credentials` (see `migrations/006_admin_auth.sql`, not yet applied).
 * Nothing in this module writes to `stud2022`, `users` or `sessions`.
 *
 * All statements are parameterized; no password, hash or OTP material is logged.
 */

export type AdminRole = "admin" | "super-admin";

export type AdminAccount = {
  /** `stud2022.id` — resolved server-side, never accepted from a client. */
  id: number;
  name: string;
  email: string;
  role: AdminRole;
  /** Legacy 32-hex digest from `stud2022.killer`; empty/absent when unset. */
  legacyHash: string | null;
};

export type AdminCredentials = {
  /** bcrypt hash created by the first successful admin login; null before that. */
  passwordHash: string | null;
  failedLogins: number;
  lockedUntil: number | null;
};

export type AdminStore = {
  /** Administrator row by e-mail; only adminlevel='Yes' + status='Active'. */
  findByEmail(email: string): Promise<AdminAccount | null>;
  /** Administrator row by `stud2022.id`; same eligibility filter. */
  findById(id: number): Promise<AdminAccount | null>;
  /** Creates the credential row if missing (race-safe, never overwrites). */
  ensureCredentialsRow(adminId: number): Promise<void>;
  readCredentials(adminId: number): Promise<AdminCredentials | null>;
  /**
   * Compare-and-swap write of the migrated bcrypt hash.
   * Returns true only when THIS call performed the migration (row was NULL).
   */
  saveMigratedHash(adminId: number, bcryptHash: string, now: number): Promise<boolean>;
  recordFailedLogin(adminId: number, failedLogins: number, lockedUntil: number | null): Promise<void>;
  clearFailures(adminId: number): Promise<void>;
};

export type AdminAuthPool = {
  query: (sql: string, params?: unknown[]) => Promise<[RowDataPacket[], unknown]>;
};

type AdminRow = RowDataPacket & {
  id: number;
  fullname: string | null;
  email: string | null;
  killer: string | null;
  super: string | null;
};

type CredentialRow = RowDataPacket & {
  password_hash: string | null;
  failed_logins: number | null;
  locked_until: Date | string | null;
};

const SELECT_ADMIN =
  "SELECT id, fullname, email, killer, `super` FROM stud2022 " +
  "WHERE adminlevel = 'Yes' AND LOWER(TRIM(status)) = 'active'";

/** `mysql2` resolves `query()` as `[ResultSetHeader, fields]` — header first. */
function affectedRows(result: unknown): number {
  return (result as { affectedRows?: number } | undefined)?.affectedRows ?? 0;
}

function toMillis(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

function mapAdmin(row: AdminRow): AdminAccount {
  const legacy = typeof row.killer === "string" ? row.killer.trim() : "";
  return {
    id: row.id,
    name: (row.fullname ?? "").trim() || "Administrator",
    email: (row.email ?? "").trim(),
    role: String(row.super ?? "").trim() === "1" ? "super-admin" : "admin",
    legacyHash: legacy.length > 0 ? legacy : null,
  };
}

function toStoreError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  return new AuthError("store-error", 500, "Account service is unavailable.");
}

export class MySqlAdminStore implements AdminStore {
  constructor(private readonly pool: AdminAuthPool) {}

  async findByEmail(email: string): Promise<AdminAccount | null> {
    const target = email.trim().toLowerCase();
    if (!target) return null;
    try {
      // Same legacy-safe lookup shape as the student store: stray whitespace and
      // case differences in `stud2022` are tolerated; the column is latin1 and a
      // parameterized MySQL string parameter is coerced by the server.
      const [rows] = await this.pool.query(
        `${SELECT_ADMIN} AND LOWER(TRIM(email)) = ? LIMIT 1`,
        [target],
      );
      const row = (rows as AdminRow[])[0];
      return row ? mapAdmin(row) : null;
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async findById(id: number): Promise<AdminAccount | null> {
    try {
      const [rows] = await this.pool.query(`${SELECT_ADMIN} AND id = ? LIMIT 1`, [id]);
      const row = (rows as AdminRow[])[0];
      return row ? mapAdmin(row) : null;
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async ensureCredentialsRow(adminId: number): Promise<void> {
    try {
      await this.pool.query("INSERT IGNORE INTO admin_credentials (stud2022_id) VALUES (?)", [adminId]);
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async readCredentials(adminId: number): Promise<AdminCredentials | null> {
    try {
      const [rows] = await this.pool.query(
        "SELECT password_hash, failed_logins, locked_until FROM admin_credentials WHERE stud2022_id = ? LIMIT 1",
        [adminId],
      );
      const row = (rows as CredentialRow[])[0];
      if (!row) return null;
      return {
        passwordHash:
          typeof row.password_hash === "string" && row.password_hash.length > 0 ? row.password_hash : null,
        failedLogins: Number(row.failed_logins ?? 0),
        lockedUntil: toMillis(row.locked_until ?? null),
      };
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async saveMigratedHash(adminId: number, bcryptHash: string, now: number): Promise<boolean> {
    try {
      const [result] = await this.pool.query(
        "UPDATE admin_credentials SET password_hash = ?, hash_algo = 'bcrypt', migrated_at = FROM_UNIXTIME(?) " +
          "WHERE stud2022_id = ? AND password_hash IS NULL",
        [bcryptHash, Math.floor(now / 1000), adminId],
      );
      return affectedRows(result) > 0;
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async recordFailedLogin(adminId: number, failedLogins: number, lockedUntil: number | null): Promise<void> {
    try {
      const lockedSec = lockedUntil ? Math.floor(lockedUntil / 1000) : null;
      await this.pool.query(
        "UPDATE admin_credentials SET failed_logins = ?, " +
          "locked_until = IF(? IS NULL, NULL, FROM_UNIXTIME(?)) WHERE stud2022_id = ?",
        [failedLogins, lockedSec, lockedSec, adminId],
      );
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async clearFailures(adminId: number): Promise<void> {
    try {
      await this.pool.query(
        "UPDATE admin_credentials SET failed_logins = 0, locked_until = NULL WHERE stud2022_id = ?",
        [adminId],
      );
    } catch (error) {
      throw toStoreError(error);
    }
  }
}

/**
 * In-memory administrator store for unit tests and local scaffolding.
 * Mirrors the MySQL contract, including the compare-and-swap migration rule.
 */
export class MemoryAdminStore implements AdminStore {
  private admins = new Map<number, AdminAccount>();
  private credentials = new Map<number, AdminCredentials>();
  /** When true, every write rejects — proves failures never authenticate. */
  failOnWrite = false;
  /** When true, every read rejects. */
  failOnRead = false;

  constructor(admins: AdminAccount[] = []) {
    for (const admin of admins) this.admins.set(admin.id, { ...admin });
  }

  private guardWrite() {
    if (this.failOnWrite) throw toStoreError(new Error("simulated write failure"));
  }

  private guardRead() {
    if (this.failOnRead) throw toStoreError(new Error("simulated read failure"));
  }

  async findByEmail(email: string): Promise<AdminAccount | null> {
    this.guardRead();
    const target = email.trim().toLowerCase();
    for (const admin of this.admins.values()) {
      if (admin.email.trim().toLowerCase() === target) return { ...admin };
    }
    return null;
  }

  async findById(id: number): Promise<AdminAccount | null> {
    this.guardRead();
    const admin = this.admins.get(id);
    return admin ? { ...admin } : null;
  }

  async ensureCredentialsRow(adminId: number): Promise<void> {
    this.guardWrite();
    if (!this.credentials.has(adminId)) {
      this.credentials.set(adminId, { passwordHash: null, failedLogins: 0, lockedUntil: null });
    }
  }

  async readCredentials(adminId: number): Promise<AdminCredentials | null> {
    this.guardRead();
    const row = this.credentials.get(adminId);
    return row ? { ...row } : null;
  }

  async saveMigratedHash(adminId: number, bcryptHash: string): Promise<boolean> {
    this.guardWrite();
    const row = this.credentials.get(adminId);
    if (!row || row.passwordHash !== null) return false;
    this.credentials.set(adminId, { ...row, passwordHash: bcryptHash, failedLogins: 0, lockedUntil: null });
    return true;
  }

  async recordFailedLogin(adminId: number, failedLogins: number, lockedUntil: number | null): Promise<void> {
    this.guardWrite();
    const row = this.credentials.get(adminId);
    if (!row) return;
    this.credentials.set(adminId, { ...row, failedLogins, lockedUntil });
  }

  async clearFailures(adminId: number): Promise<void> {
    this.guardWrite();
    const row = this.credentials.get(adminId);
    if (!row) return;
    this.credentials.set(adminId, { ...row, failedLogins: 0, lockedUntil: null });
  }

  /** Test helper: the stored bcrypt hash. Never reachable from an API response. */
  storedHash(adminId: number): string | null {
    return this.credentials.get(adminId)?.passwordHash ?? null;
  }

  /** Test helper: the stored legacy hash, to prove it is never modified. */
  legacyHash(adminId: number): string | null {
    return this.admins.get(adminId)?.legacyHash ?? null;
  }

  /** Test helper: simulate a legacy row change (e.g. the portal re-hashed it). */
  updateAdmin(adminId: number, patch: Partial<AdminAccount>): void {
    const current = this.admins.get(adminId);
    if (current) this.admins.set(adminId, { ...current, ...patch });
  }

  /** Test helper: simulate `adminlevel`/`status` being revoked by the portal. */
  removeAdmin(adminId: number): void {
    this.admins.delete(adminId);
  }
}
