import "server-only";

import type { RowDataPacket } from "mysql2/promise";

import { AuthError } from "./auth-errors";
import type { AdminSessionRecord, AdminSessionStore } from "./admin-sessions";

/**
 * MySQL-backed administrator session repository (`admin_sessions`).
 *
 * Separate from `MySqlSessionStore` on purpose: the student `sessions` table has
 * a foreign key to `users.id`, and administrators are `stud2022` rows, not
 * `users` rows. See `migrations/006_admin_auth.sql`.
 *
 * Parameterized statements only; tokens/hashes are never logged.
 */

export type AdminSessionPool = {
  query: (sql: string, params?: unknown[]) => Promise<[RowDataPacket[], unknown]>;
};

type AdminSessionRow = RowDataPacket & {
  id: number;
  stud2022_id: number;
  token_hash: string;
  expires_at: Date | string;
  created_at: Date | string;
  last_seen_at: Date | string;
  request_ip: string | null;
  user_agent: string | null;
};

const SELECT_COLS =
  "id, stud2022_id, token_hash, expires_at, created_at, last_seen_at, request_ip, user_agent";

/**
 * `mysql2` resolves `query()` as `[ResultSetHeader, fields]`: the write metadata
 * (`affectedRows`) is on the FIRST element, the second is `undefined` for
 * INSERT/UPDATE/DELETE. Reading it off the second element threw a TypeError that
 * surfaced as a 500 "Account service is unavailable." in the student reset flow
 * once already — do not reintroduce that shape here.
 */
function affectedRows(result: unknown): number {
  return (result as { affectedRows?: number } | undefined)?.affectedRows ?? 0;
}

function toMillis(value: Date | string): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : Date.now();
}

function mapRow(row: AdminSessionRow): AdminSessionRecord {
  return {
    id: String(row.id),
    adminId: row.stud2022_id,
    tokenHash: row.token_hash,
    expiresAt: toMillis(row.expires_at),
    createdAt: toMillis(row.created_at),
    lastSeenAt: toMillis(row.last_seen_at),
    requestIp: row.request_ip,
    userAgent: row.user_agent,
  };
}

function toStoreError(error: unknown): AuthError {
  if (error instanceof AuthError) return error;
  return new AuthError("store-error", 500, "Account service is unavailable.");
}

export class MySqlAdminSessionStore implements AdminSessionStore {
  constructor(private readonly pool: AdminSessionPool) {}

  async create(record: AdminSessionRecord): Promise<void> {
    try {
      await this.pool.query(
        "INSERT INTO admin_sessions (stud2022_id, token_hash, expires_at, request_ip, user_agent) " +
          "VALUES (?, ?, FROM_UNIXTIME(?), ?, ?)",
        [
          record.adminId,
          record.tokenHash,
          Math.floor(record.expiresAt / 1000),
          record.requestIp,
          record.userAgent,
        ],
      );
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async findByTokenHash(tokenHash: string): Promise<AdminSessionRecord | null> {
    try {
      const [rows] = await this.pool.query(
        `SELECT ${SELECT_COLS} FROM admin_sessions WHERE token_hash = ? LIMIT 1`,
        [tokenHash],
      );
      const row = (rows as AdminSessionRow[])[0];
      return row ? mapRow(row) : null;
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async touch(id: string, lastSeenAt: number): Promise<void> {
    const numericId = Number(id);
    try {
      if (!Number.isInteger(numericId)) return;
      await this.pool.query("UPDATE admin_sessions SET last_seen_at = FROM_UNIXTIME(?) WHERE id = ?", [
        Math.floor(lastSeenAt / 1000),
        numericId,
      ]);
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async revokeByTokenHash(tokenHash: string): Promise<boolean> {
    try {
      const [result] = await this.pool.query("DELETE FROM admin_sessions WHERE token_hash = ?", [tokenHash]);
      return affectedRows(result) > 0;
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async revokeAllForAdmin(adminId: number): Promise<number> {
    try {
      const [result] = await this.pool.query("DELETE FROM admin_sessions WHERE stud2022_id = ?", [adminId]);
      return affectedRows(result);
    } catch (error) {
      throw toStoreError(error);
    }
  }

  async deleteExpired(now: number): Promise<number> {
    try {
      const [result] = await this.pool.query(
        "DELETE FROM admin_sessions WHERE expires_at <= FROM_UNIXTIME(?)",
        [Math.floor(now / 1000)],
      );
      return affectedRows(result);
    } catch (error) {
      throw toStoreError(error);
    }
  }
}
