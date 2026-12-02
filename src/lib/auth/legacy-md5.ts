import { createHash, timingSafeEqual } from "node:crypto";

import "server-only";

/**
 * Legacy administrator password verification (`stud2022.killer`).
 *
 * The legacy portal's exact formula is NOT confirmed: this repository contains
 * no PHP source, no SQL routine and no reference to `killer` anywhere (see
 * `docs/legacy-md5-verification.md`). Only the *shape* is known — 32 hexadecimal
 * characters for all five administrators — which is consistent with MD5 and
 * nothing more.
 *
 * Therefore this module is **disabled by default and fails closed**:
 *
 *   ADMIN_LEGACY_MD5_LAYOUT unset/empty  -> { status: "disabled" }   (no login)
 *   ADMIN_LEGACY_MD5_LAYOUT=plain        -> md5(password)
 *   ADMIN_LEGACY_MD5_LAYOUT=prefix       -> md5(salt + password)
 *   ADMIN_LEGACY_MD5_LAYOUT=suffix       -> md5(password + salt)
 *
 * The layout may only be set once the formula has been *proven* for the admin
 * being verified — with the portal source, or with a known plaintext/hash pair
 * (scripts/verify-legacy-md5.mjs). Nothing here ever writes `stud2022`.
 *
 * Passwords and hashes are never logged and never returned to callers.
 */

export const LEGACY_MD5_LAYOUT_ENV = "ADMIN_LEGACY_MD5_LAYOUT";
export const LEGACY_MD5_SALT_ENV = "ADMIN_LEGACY_MD5_SALT";

export type LegacyMd5Layout = "plain" | "prefix" | "suffix";

export type LegacyMd5Config = {
  layout: LegacyMd5Layout;
  salt: string;
};

export type LegacyVerificationOutcome =
  /** No confirmed formula: legacy sign-in must be refused, never guessed. */
  | { status: "disabled" }
  /** Stored value is not a 32-hex digest (blank or a different algorithm). */
  | { status: "invalid-hash" }
  | { status: "mismatch" }
  | { status: "match" };

const LEGACY_HASH_RE = /^[0-9a-fA-F]{32}$/;
const LAYOUTS: readonly LegacyMd5Layout[] = ["plain", "prefix", "suffix"];

/** True only for a 32-character hexadecimal digest (case-insensitive). */
export function isLegacyMd5Shape(value: unknown): value is string {
  return typeof value === "string" && LEGACY_HASH_RE.test(value);
}

/** Lowercase hexadecimal MD5 of the UTF-8 bytes of `input`. */
export function md5Hex(input: string): string {
  return createHash("md5").update(input, "utf8").digest("hex");
}

/**
 * Reads the confirmed formula from the environment.
 * Returns `null` unless a valid layout is configured — that is the safe default.
 */
export function readLegacyMd5Config(env: NodeJS.ProcessEnv = process.env): LegacyMd5Config | null {
  const raw = env[LEGACY_MD5_LAYOUT_ENV]?.trim().toLowerCase();
  if (!raw) return null;
  if (!LAYOUTS.includes(raw as LegacyMd5Layout)) return null;
  return { layout: raw as LegacyMd5Layout, salt: env[LEGACY_MD5_SALT_ENV] ?? "" };
}

/** Whether legacy verification is enabled at all (for diagnostics/log codes only). */
export function isLegacyVerificationEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return readLegacyMd5Config(env) !== null;
}

/** The digest a legacy portal using `config` would have stored for `password`. */
export function legacyDigest(password: string, config: LegacyMd5Config): string {
  if (config.layout === "prefix") return md5Hex(`${config.salt}${password}`);
  if (config.layout === "suffix") return md5Hex(`${password}${config.salt}`);
  return md5Hex(password);
}

/** Constant-time comparison of two hexadecimal digests (case-insensitive, hex-decoded). */
export function hexDigestsEqual(a: string, b: string): boolean {
  if (!isLegacyMd5Shape(a) || !isLegacyMd5Shape(b)) return false;
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Verifies `password` against the stored legacy hash, but ONLY with a confirmed
 * formula. An empty password, a missing/foreign-shaped hash or an unset formula
 * never authenticate anybody.
 */
export function verifyLegacyPassword(
  password: unknown,
  storedHash: unknown,
  env: NodeJS.ProcessEnv = process.env,
): LegacyVerificationOutcome {
  if (typeof password !== "string" || password.length === 0) return { status: "mismatch" };
  if (!isLegacyMd5Shape(storedHash)) return { status: "invalid-hash" };

  const config = readLegacyMd5Config(env);
  if (!config) return { status: "disabled" };

  return hexDigestsEqual(legacyDigest(password, config), storedHash)
    ? { status: "match" }
    : { status: "mismatch" };
}
