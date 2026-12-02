import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import "server-only";

import { AuthError, unauthorized } from "./auth-errors";

/**
 * Administrator session tokens (mobile admin app) — deliberately separate from
 * the student session service in `sessions.ts`.
 *
 * 256-bit opaque tokens; only the SHA-256 hash is stored (`admin_sessions`).
 * Tokens are presented as `Authorization: Bearer`, never as a cookie, so an
 * admin session can never be confused with a student session and there is no
 * CSRF surface.
 *
 * The 12-hour TTL here is a *session* limit. It is unrelated to the background
 * background rule, which lives in `admin-away.ts`.
 */

export const ADMIN_SESSION_TTL_ENV = "ADMIN_SESSION_TTL_HOURS";
export const DEFAULT_ADMIN_SESSION_TTL_MS = 12 * 60 * 60_000;
const MIN_TTL_HOURS = 1;
const MAX_TTL_HOURS = 24 * 7;

/** 12 hours by default; clamped to a sane range if configured. */
export function readAdminSessionTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[ADMIN_SESSION_TTL_ENV]?.trim();
  if (!raw) return DEFAULT_ADMIN_SESSION_TTL_MS;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours < MIN_TTL_HOURS || hours > MAX_TTL_HOURS) {
    return DEFAULT_ADMIN_SESSION_TTL_MS;
  }
  return Math.round(hours * 60 * 60_000);
}

export type AdminSessionRecord = {
  id: string;
  /** `stud2022.id` — always resolved server-side from the token. */
  adminId: number;
  tokenHash: string;
  expiresAt: number;
  createdAt: number;
  lastSeenAt: number;
  requestIp: string | null;
  userAgent: string | null;
};

export type AdminSessionStore = {
  create(record: AdminSessionRecord): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<AdminSessionRecord | null>;
  touch(id: string, lastSeenAt: number): Promise<void>;
  revokeByTokenHash(tokenHash: string): Promise<boolean>;
  revokeAllForAdmin(adminId: number): Promise<number>;
  deleteExpired(now: number): Promise<number>;
};

export function generateAdminSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashAdminSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function createAdminSession(
  store: AdminSessionStore,
  input: {
    adminId: number;
    requestIp?: string | null;
    userAgent?: string | null;
    now?: number;
    ttlMs?: number;
  },
): Promise<{ record: AdminSessionRecord; token: string }> {
  const now = input.now ?? Date.now();
  const ttlMs = input.ttlMs ?? DEFAULT_ADMIN_SESSION_TTL_MS;
  const token = generateAdminSessionToken();
  const record: AdminSessionRecord = {
    id: `asess-${now.toString(36)}-${randomBytes(4).toString("hex")}`,
    adminId: input.adminId,
    tokenHash: hashAdminSessionToken(token),
    expiresAt: now + ttlMs,
    createdAt: now,
    lastSeenAt: now,
    requestIp: input.requestIp ?? null,
    userAgent: (input.userAgent ?? null)?.slice(0, 255) ?? null,
  };
  await store.create(record);
  return { record, token };
}

export type ValidatedAdminSession = { adminId: number; record: AdminSessionRecord };

/** Returns null for missing/expired/unknown tokens (callers map to 401). */
export async function validateAdminSession(
  store: AdminSessionStore,
  token: string | null | undefined,
  now = Date.now(),
): Promise<ValidatedAdminSession | null> {
  if (!token || typeof token !== "string" || token.length < 32) return null;
  const tokenHash = hashAdminSessionToken(token);
  const record = await store.findByTokenHash(tokenHash);
  if (!record) return null;
  if (!safeEqualHex(record.tokenHash, tokenHash)) return null;
  if (record.expiresAt <= now) return null;
  return { adminId: record.adminId, record };
}

/** Throws 401 when no valid admin session exists. */
export async function requireAdminSessionToken(
  store: AdminSessionStore,
  token: string | null | undefined,
  now = Date.now(),
): Promise<ValidatedAdminSession> {
  const valid = await validateAdminSession(store, token, now);
  if (!valid) throw unauthorized("Administrator sign-in required.");
  return valid;
}

/**
 * Revokes exactly one session token.
 *
 * Unlike the student helper this does NOT swallow store failures: a logout that
 * silently failed would leave a usable token behind while the app reports
 * success. Storage errors propagate so the route can answer 500.
 */
export async function revokeAdminSession(
  store: AdminSessionStore,
  token: string | null | undefined,
): Promise<boolean> {
  if (!token) return false;
  return store.revokeByTokenHash(hashAdminSessionToken(token));
}

/** In-memory session store for tests and local scaffolding. */
export class MemoryAdminSessionStore implements AdminSessionStore {
  private rows = new Map<string, AdminSessionRecord>();
  failOnWrite = false;

  /** Mirrors `MySqlAdminSessionStore`: driver failures surface as store-error. */
  private failWrite(): never {
    throw new AuthError("store-error", 500, "Account service is unavailable.");
  }

  async create(record: AdminSessionRecord) {
    if (this.failOnWrite) this.failWrite();
    this.rows.set(record.tokenHash, { ...record });
  }

  async findByTokenHash(tokenHash: string) {
    const row = this.rows.get(tokenHash);
    return row ? { ...row } : null;
  }

  async touch(id: string, lastSeenAt: number) {
    for (const [key, row] of this.rows) {
      if (row.id === id) this.rows.set(key, { ...row, lastSeenAt });
    }
  }

  async revokeByTokenHash(tokenHash: string) {
    if (this.failOnWrite) this.failWrite();
    return this.rows.delete(tokenHash);
  }

  async revokeAllForAdmin(adminId: number) {
    let removed = 0;
    for (const [key, row] of this.rows) {
      if (row.adminId === adminId) {
        this.rows.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  async deleteExpired(now: number) {
    let removed = 0;
    for (const [key, row] of this.rows) {
      if (row.expiresAt <= now) {
        this.rows.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  get size() {
    return this.rows.size;
  }
}
