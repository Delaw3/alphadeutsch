import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const { MySqlAdminStore, MemoryAdminStore } = require("../build/auth/mysql-admins.js");
const { MySqlAdminSessionStore } = require("../build/auth/mysql-admin-sessions.js");
const {
  createAdminSession,
  hashAdminSessionToken,
  validateAdminSession,
  revokeAdminSession,
  readAdminSessionTtlMs,
  DEFAULT_ADMIN_SESSION_TTL_MS,
} = require("../build/auth/admin-sessions.js");

/**
 * Mirrors `mysql2/promise`: writes resolve `[ResultSetHeader, undefined]`, so the
 * write metadata is ONLY on the first tuple element.
 */
class FakePool {
  constructor({ rows = [], affectedRows = 0, error = null } = {}) {
    this.rows = rows;
    this.affectedRows = affectedRows;
    this.error = error;
    this.calls = [];
  }

  async query(sql, params = []) {
    this.calls.push({ sql, params });
    if (this.error) throw this.error;
    if (/^\s*select/i.test(sql)) return [this.rows, []];
    return [{ affectedRows: this.affectedRows, insertId: 1 }, undefined];
  }
}

describe("admin credential store (MySQL)", () => {
  it("resolves administrators only from adminlevel='Yes' + active rows", async () => {
    const pool = new FakePool({
      rows: [
        { id: 42, fullname: "Amina Admin", email: "amina@example.com", killer: "a".repeat(32), super: "1" },
      ],
    });
    const store = new MySqlAdminStore(pool);

    const admin = await store.findByEmail("  Amina@Example.com ");
    assert.ok(admin);
    assert.equal(admin.id, 42);
    assert.equal(admin.role, "super-admin", "super='1' is a super-admin");
    assert.equal(admin.legacyHash, "a".repeat(32));

    const [call] = pool.calls;
    assert.match(call.sql, /adminlevel = 'Yes'/);
    assert.match(call.sql, /LOWER\(TRIM\(status\)\) = 'active'/);
    assert.deepEqual(call.params, ["amina@example.com"], "the e-mail is normalized and parameterized");
    assert.ok(!call.sql.includes("amina@example.com"), "no value is interpolated into the SQL");
  });

  it("maps super='0' to admin and treats a blank legacy hash as absent", async () => {
    const pool = new FakePool({
      rows: [{ id: 7, fullname: "Second", email: "second@example.com", killer: "   ", super: "0" }],
    });
    const admin = await new MySqlAdminStore(pool).findByEmail("second@example.com");
    assert.equal(admin.role, "admin");
    assert.equal(admin.legacyHash, null);
  });

  it("migrates with a compare-and-swap only while password_hash IS NULL", async () => {
    const won = new FakePool({ affectedRows: 1 });
    assert.equal(await new MySqlAdminStore(won).saveMigratedHash(42, "$2b$12$hash", 1_700_000_000_000), true);
    assert.match(won.calls[0].sql, /WHERE stud2022_id = \? AND password_hash IS NULL/);
    assert.equal(won.calls[0].params[0], "$2b$12$hash");

    const lost = new FakePool({ affectedRows: 0 });
    assert.equal(await new MySqlAdminStore(lost).saveMigratedHash(42, "$2b$12$other", 0), false);
  });

  it("never writes to the legacy stud2022 table", async () => {
    const pool = new FakePool({ affectedRows: 1 });
    const store = new MySqlAdminStore(pool);

    await store.ensureCredentialsRow(42);
    await store.saveMigratedHash(42, "$2b$12$hash", 1);
    await store.recordFailedLogin(42, 1, null);
    await store.clearFailures(42);

    for (const call of pool.calls) {
      // `stud2022_id` is a column of admin_credentials; the legacy TABLE must
      // never appear as a write target.
      assert.ok(
        !/\b(from|into|update|join)\s+`?stud2022`?\b/i.test(call.sql),
        `unexpected stud2022 write: ${call.sql}`,
      );
      assert.match(call.sql, /admin_credentials/);
    }
  });

  it("reports driver failures as store-error", async () => {
    const pool = new FakePool({
      error: Object.assign(new Error("denied"), { code: "ER_TABLEACCESS_DENIED_ERROR" }),
    });
    await assert.rejects(
      () => new MySqlAdminStore(pool).findByEmail("amina@example.com"),
      (error) => error.code === "store-error" && error.status === 500,
    );
  });
});

describe("admin session store (MySQL)", () => {
  it("inserts only the SHA-256 hash of the token", async () => {
    const pool = new FakePool();
    const store = new MySqlAdminSessionStore(pool);
    const { token, record } = await createAdminSession(store, { adminId: 42, now: 1_700_000_000_000 });

    const [call] = pool.calls;
    assert.match(call.sql, /INSERT INTO admin_sessions/);
    assert.equal(call.params[1], createHash("sha256").update(token, "utf8").digest("hex"));
    assert.equal(call.params[1], record.tokenHash);
    assert.ok(!call.params.includes(token), "the raw token is never persisted");
  });

  it("reads the affected-row count from the result header", async () => {
    const removed = new MySqlAdminSessionStore(new FakePool({ affectedRows: 1 }));
    assert.equal(await removed.revokeByTokenHash(hashAdminSessionToken("x".repeat(64))), true);

    const missing = new MySqlAdminSessionStore(new FakePool({ affectedRows: 0 }));
    assert.equal(await missing.revokeByTokenHash(hashAdminSessionToken("y".repeat(64))), false);

    const all = new MySqlAdminSessionStore(new FakePool({ affectedRows: 3 }));
    assert.equal(await all.revokeAllForAdmin(42), 3);

    const expired = new MySqlAdminSessionStore(new FakePool({ affectedRows: 2 }));
    assert.equal(await expired.deleteExpired(1_700_000_000_000), 2);
  });

  it("validates, expires and revokes tokens", async () => {
    const pool = new FakePool();
    const store = new MySqlAdminSessionStore(pool);
    const now = 1_700_000_000_000;
    const { token, record } = await createAdminSession(store, { adminId: 42, now, ttlMs: 60_000 });

    pool.rows = [
      {
        id: 1,
        stud2022_id: 42,
        token_hash: record.tokenHash,
        expires_at: new Date(record.expiresAt),
        created_at: new Date(record.createdAt),
        last_seen_at: new Date(record.lastSeenAt),
        request_ip: null,
        user_agent: null,
      },
    ];

    const valid = await validateAdminSession(store, token, now + 1000);
    assert.equal(valid.adminId, 42);

    assert.equal(await validateAdminSession(store, token, now + 60_000), null, "expiry is absolute");
    assert.equal(await validateAdminSession(store, "z".repeat(64), now), null, "unknown token");
    assert.equal(await validateAdminSession(store, "short", now), null, "malformed token");

    const revokedStore = new MySqlAdminSessionStore(new FakePool({ affectedRows: 1 }));
    assert.equal(await revokeAdminSession(revokedStore, token), true);
    assert.equal(await revokeAdminSession(revokedStore, null), false);
  });

  it("uses a 12-hour default lifetime", () => {
    assert.equal(readAdminSessionTtlMs({}), 12 * 60 * 60_000);
    assert.equal(readAdminSessionTtlMs({ ADMIN_SESSION_TTL_HOURS: "2" }), 2 * 60 * 60_000);
    assert.equal(readAdminSessionTtlMs({ ADMIN_SESSION_TTL_HOURS: "nonsense" }), DEFAULT_ADMIN_SESSION_TTL_MS);
  });
});

describe("memory admin store contract", () => {
  it("only allows the first migration to win (compare-and-swap)", async () => {
    const store = new MemoryAdminStore([
      { id: 1, name: "A", email: "a@example.com", role: "admin", legacyHash: null },
    ]);
    await store.ensureCredentialsRow(1);
    assert.equal(await store.saveMigratedHash(1, "$2b$12$first"), true);
    assert.equal(await store.saveMigratedHash(1, "$2b$12$second"), false);
    assert.equal(store.storedHash(1), "$2b$12$first");
  });
});
