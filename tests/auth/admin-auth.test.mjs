import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const { AdminService } = require("../build/auth/admin-service.js");
const { MemoryAdminStore } = require("../build/auth/mysql-admins.js");
const { MemoryAdminSessionStore } = require("../build/auth/admin-sessions.js");
const { md5Hex, readLegacyMd5Config, verifyLegacyPassword } = require("../build/auth/legacy-md5.js");

/** Confirmed production formula — mirrors `.env.example`. */
const ENABLED = { ADMIN_LEGACY_MD5_LAYOUT: "plain" };
/** Default state in an environment with no admin configuration: fail closed. */
const DISABLED = {};

const ADMIN_ID = 42;
const ADMIN_EMAIL = "amina.admin@example.com";
const LEGACY_PASSWORD = "Legacy!Pass123";
const SECOND_ID = 7;
const SECOND_EMAIL = "bob.admin@example.com";
const SECOND_PASSWORD = "Other!Pass123";

function build({ legacyEnv = ENABLED, now, ttlMs } = {}) {
  const admins = new MemoryAdminStore([
    {
      id: ADMIN_ID,
      name: "Amina Admin",
      email: ADMIN_EMAIL,
      role: "super-admin",
      legacyHash: md5Hex(LEGACY_PASSWORD),
    },
    {
      id: SECOND_ID,
      name: "Bob Admin",
      email: SECOND_EMAIL,
      role: "admin",
      legacyHash: md5Hex(SECOND_PASSWORD),
    },
  ]);
  const sessions = new MemoryAdminSessionStore();
  const service = new AdminService({ admins, sessions, passwordCost: 4, legacyEnv, now, sessionTtlMs: ttlMs });
  return { service, admins, sessions };
}

const isAuthError = (code) => (error) => error && error.code === code;

function signin(service, overrides = {}) {
  return service.signin({
    email: ADMIN_EMAIL,
    password: LEGACY_PASSWORD,
    clientIp: "ip-default",
    userAgent: "admin-app-test",
    ...overrides,
  });
}

describe("legacy hash verification module", () => {
  it("stays disabled until a confirmed layout is configured", () => {
    assert.equal(readLegacyMd5Config({}), null);
    assert.equal(readLegacyMd5Config({ ADMIN_LEGACY_MD5_LAYOUT: "   " }), null);
    assert.equal(readLegacyMd5Config({ ADMIN_LEGACY_MD5_LAYOUT: "plain-ish" }), null);
    assert.deepEqual(readLegacyMd5Config({ ADMIN_LEGACY_MD5_LAYOUT: "PLAIN" }), { layout: "plain", salt: "" });
  });

  it("refuses to guess when the formula is unconfirmed", () => {
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, md5Hex(LEGACY_PASSWORD), DISABLED).status, "disabled");
  });

  it("rejects values that are not 32-hex digests", () => {
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, null, ENABLED).status, "invalid-hash");
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, "", ENABLED).status, "invalid-hash");
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, "$2b$12$nothash", ENABLED).status, "invalid-hash");
  });

  it("matches case-insensitively and supports the confirmed layouts", () => {
    const hash = md5Hex(LEGACY_PASSWORD);
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, hash.toUpperCase(), ENABLED).status, "match");
    assert.equal(verifyLegacyPassword(LEGACY_PASSWORD, hash, ENABLED).status, "match");
    assert.equal(verifyLegacyPassword("wrong", hash, ENABLED).status, "mismatch");
    assert.equal(verifyLegacyPassword("", hash, ENABLED).status, "mismatch");

    const salted = md5Hex(`pepper${LEGACY_PASSWORD}`);
    assert.equal(
      verifyLegacyPassword(LEGACY_PASSWORD, salted, { ADMIN_LEGACY_MD5_LAYOUT: "prefix", ADMIN_LEGACY_MD5_SALT: "pepper" }).status,
      "match",
    );
    const suffixed = md5Hex(`${LEGACY_PASSWORD}pepper`);
    assert.equal(
      verifyLegacyPassword(LEGACY_PASSWORD, suffixed, { ADMIN_LEGACY_MD5_LAYOUT: "suffix", ADMIN_LEGACY_MD5_SALT: "pepper" }).status,
      "match",
    );
  });

  it("implements the confirmed production formula: plain md5 of the raw password", () => {
    // The verifier reported "plain: md5(password)" for a real administrator, so
    // the stored value is md5(raw UTF-8 password) with no trim, salt or
    // double-hash — reproduced here with an independent hasher.
    const password = "Awka#Admin2026";
    const stored = createHash("md5").update(password, "utf8").digest("hex");

    assert.equal(verifyLegacyPassword(password, stored, ENABLED).status, "match");
    assert.equal(verifyLegacyPassword(` ${password}`, stored, ENABLED).status, "mismatch", "no trimming");
    assert.equal(verifyLegacyPassword(password.toUpperCase(), stored, ENABLED).status, "mismatch", "case-sensitive input");
  });

  it("ignores a leftover salt under the plain layout", () => {
    const password = "Awka#Admin2026";
    const stored = createHash("md5").update(password, "utf8").digest("hex");
    assert.equal(
      verifyLegacyPassword(password, stored, {
        ADMIN_LEGACY_MD5_LAYOUT: "plain",
        ADMIN_LEGACY_MD5_SALT: "leftover-value",
      }).status,
      "match",
      "plain must stay md5(password) even if a salt is still configured",
    );
  });

  it("stays disabled when the layout is absent, even with a salt configured", () => {
    const password = "Awka#Admin2026";
    const stored = createHash("md5").update(password, "utf8").digest("hex");

    assert.equal(verifyLegacyPassword(password, stored, { ADMIN_LEGACY_MD5_SALT: "any" }).status, "disabled");
    assert.equal(verifyLegacyPassword(password, stored, { ADMIN_LEGACY_MD5_LAYOUT: "" }).status, "disabled");
    assert.equal(
      verifyLegacyPassword(password, stored, { ADMIN_LEGACY_MD5_LAYOUT: "plain-ish" }).status,
      "disabled",
      "an unrecognised layout value must not enable the path",
    );
  });
});

describe("administrator sign-in and progressive migration", () => {
  it("migrates the legacy password to bcrypt on the first login", async () => {
    const { service, admins, sessions } = build();

    const result = await signin(service);
    assert.ok(result.sessionToken.length >= 64, "a 256-bit token is issued");
    assert.equal(result.admin.id, ADMIN_ID);
    assert.equal(result.admin.role, "super-admin");

    const stored = admins.storedHash(ADMIN_ID);
    assert.match(stored, /^\$2[aby]\$04\$/, "a bcrypt hash was created (cost 4 in tests)");
    assert.equal(admins.legacyHash(ADMIN_ID), md5Hex(LEGACY_PASSWORD), "the legacy hash is untouched");
    assert.equal(sessions.size, 1);
    assert.ok(!JSON.stringify(result).includes(stored), "no hash is exposed in the response");
    assert.ok(!JSON.stringify(result).includes(md5Hex(LEGACY_PASSWORD)), "no legacy hash is exposed");
  });

  it("uses bcrypt afterwards and never falls back to the legacy hash", async () => {
    const { service, admins } = build();
    await signin(service);

    // The portal re-hashes the password to something else: irrelevant now.
    admins.updateAdmin(ADMIN_ID, { legacyHash: md5Hex("PortalChangedThis") });

    const again = await signin(service, { clientIp: "ip-2" });
    assert.ok(again.sessionToken, "bcrypt still authenticates the real password");

    await assert.rejects(
      () => signin(service, { password: "PortalChangedThis", clientIp: "ip-3" }),
      isAuthError("invalid-credentials"),
      "a value that only matches the legacy hash must be rejected once bcrypt exists",
    );
  });

  it("rejects a wrong password on the first login without storing anything", async () => {
    const { service, admins, sessions } = build();

    await assert.rejects(
      () => signin(service, { password: "not-the-password", clientIp: "ip-wrong" }),
      isAuthError("invalid-credentials"),
    );
    assert.equal(admins.storedHash(ADMIN_ID), null, "no bcrypt hash on a failed attempt");
    assert.equal(admins.legacyHash(ADMIN_ID), md5Hex(LEGACY_PASSWORD));
    assert.equal(sessions.size, 0);
  });

  it("fails closed while the legacy formula is unconfigured", async () => {
    // No layout, salt only, or a blank/unrecognised layout must all refuse —
    // this is what keeps an environment without the configuration disabled.
    for (const legacyEnv of [DISABLED, { ADMIN_LEGACY_MD5_SALT: "leftover" }, { ADMIN_LEGACY_MD5_LAYOUT: "   " }]) {
      const { service, admins, sessions } = build({ legacyEnv });

      await assert.rejects(() => signin(service), isAuthError("admin-migration-disabled"));
      assert.equal(admins.storedHash(ADMIN_ID), null, "no bcrypt hash is written");
      assert.equal(sessions.size, 0, "no session is created");
    }
  });

  it("refuses a password whose legacy hash shape is unusable", async () => {
    const { service, admins } = build();
    admins.updateAdmin(ADMIN_ID, { legacyHash: null });

    await assert.rejects(() => signin(service), isAuthError("invalid-credentials"));
    assert.equal(admins.storedHash(ADMIN_ID), null);
  });
});

describe("administrator authorization boundaries", () => {
  it("does not let a non-administrator account sign in", async () => {
    const { service, admins, sessions } = build();

    // A student-style account simply does not exist in the admin store, which is
    // the only place administrator identity is read from.
    await assert.rejects(
      () => signin(service, { email: "student@example.com", password: "Student!Pass1", clientIp: "ip-student" }),
      isAuthError("invalid-credentials"),
    );
    assert.equal(sessions.size, 0);

    // Unknown e-mail and wrong password are indistinguishable.
    const unknownError = await service
      .signin({ email: "nobody@example.com", password: "x", clientIp: "ip-unknown" })
      .catch((error) => error);
    const wrongError = await service
      .signin({ email: ADMIN_EMAIL, password: "wrong-password", clientIp: "ip-wrong-2" })
      .catch((error) => error);
    assert.equal(unknownError.code, "invalid-credentials");
    assert.equal(wrongError.code, "invalid-credentials");
    assert.equal(unknownError.message, wrongError.message);
    assert.equal(admins.storedHash(ADMIN_ID), null);
  });

  it("locks the account after five failed attempts", async () => {
    const { service } = build();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await assert.rejects(
        () => signin(service, { password: "nope", clientIp: `ip-lock-${attempt}` }),
        isAuthError("invalid-credentials"),
      );
    }
    await assert.rejects(
      () => signin(service, { clientIp: "ip-lock-final" }),
      isAuthError("account-locked"),
      "the correct password is refused while locked",
    );
  });

  it("rate-limits sign-in attempts per IP", async () => {
    const { service } = build();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await assert.rejects(
        () => service.signin({ email: `guess${attempt}@example.com`, password: "x", clientIp: "ip-burst" }),
        isAuthError("invalid-credentials"),
      );
    }
    await assert.rejects(
      () => service.signin({ email: "guess@example.com", password: "x", clientIp: "ip-burst" }),
      isAuthError("rate-limited"),
    );
  });

  it("never authenticates when the store fails", async () => {
    const { service, admins, sessions } = build();
    admins.failOnRead = true;

    await assert.rejects(() => signin(service), isAuthError("store-error"));
    assert.equal(sessions.size, 0);
  });

  it("never authenticates when the session cannot be created", async () => {
    const { service, sessions } = build();
    sessions.failOnWrite = true;

    const error = await signin(service).catch((thrown) => thrown);
    assert.equal(error.code, "store-error");
    assert.equal(error.sessionToken, undefined, "no token is ever issued on failure");
    assert.equal(sessions.size, 0);
  });

  it("handles concurrent first logins safely", async () => {
    const { service, admins } = build();

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) => signin(service, { clientIp: `ip-race-${index}` })),
    );
    assert.equal(results.length, 6, "every concurrent attempt completed");
    for (const result of results) assert.ok(result.sessionToken);

    const stored = admins.storedHash(ADMIN_ID);
    assert.match(stored, /^\$2[aby]\$04\$/, "exactly one bcrypt hash exists");
    assert.equal(admins.legacyHash(ADMIN_ID), md5Hex(LEGACY_PASSWORD), "the legacy hash is untouched");

    // The stored hash really is the migrated password.
    const verify = await signin(service, { clientIp: "ip-race-after" });
    assert.ok(verify.sessionToken);
  });
});

describe("administrator sessions", () => {
  it("validates a token and resolves the identity from the database", async () => {
    const { service } = build();
    const { sessionToken } = await signin(service);

    const session = await service.session(sessionToken);
    assert.equal(session.admin.id, ADMIN_ID);
    assert.equal(session.admin.email, ADMIN_EMAIL);
    assert.equal(session.admin.role, "super-admin");
    assert.ok(session.expiresAt > Date.now(), "a 12-hour expiry is returned");
  });

  it("rejects missing, unknown and tampered tokens", async () => {
    const { service } = build();
    await assert.rejects(() => service.session(null), isAuthError("unauthorized"));
    await assert.rejects(() => service.session("short"), isAuthError("unauthorized"));
    await assert.rejects(() => service.session("a".repeat(64)), isAuthError("unauthorized"));

    const { sessionToken } = await signin(service);
    const tampered = `${sessionToken.slice(0, -1)}${sessionToken.endsWith("0") ? "1" : "0"}`;
    await assert.rejects(() => service.session(tampered), isAuthError("unauthorized"));
  });

  it("rejects an expired token even if it was never revoked", async () => {
    let clock = 1_700_000_000_000;
    const { service } = build({ now: () => clock, ttlMs: 60_000 });
    const { sessionToken } = await signin(service);

    clock += 59_000;
    assert.ok(await service.session(sessionToken), "still valid just before expiry");

    clock += 1_000;
    await assert.rejects(() => service.session(sessionToken), isAuthError("unauthorized"));
  });

  it("keeps each administrator's session scoped to that administrator", async () => {
    const { service } = build();
    const amina = await signin(service);
    const bob = await signin(service, {
      email: SECOND_EMAIL,
      password: SECOND_PASSWORD,
      clientIp: "ip-bob",
    });

    assert.equal((await service.session(amina.sessionToken)).admin.id, ADMIN_ID);
    assert.equal((await service.session(bob.sessionToken)).admin.id, SECOND_ID);
    assert.notEqual(amina.sessionToken, bob.sessionToken);
  });

  it("drops access as soon as the administrator is no longer eligible", async () => {
    const { service, admins, sessions } = build();
    const { sessionToken } = await signin(service);
    assert.equal(sessions.size, 1);

    // The portal sets adminlevel='No' or status='Inactive'.
    admins.removeAdmin(ADMIN_ID);

    await assert.rejects(() => service.session(sessionToken), isAuthError("unauthorized"));
    assert.equal(sessions.size, 0, "the now-useless session row is removed");
  });

  it("logout revokes only the presented session", async () => {
    const { service } = build();
    const amina = await signin(service);
    const bob = await signin(service, { email: SECOND_EMAIL, password: SECOND_PASSWORD, clientIp: "ip-bob-2" });

    assert.deepEqual(await service.signout(amina.sessionToken), { signedOut: true });

    await assert.rejects(() => service.session(amina.sessionToken), isAuthError("unauthorized"));
    assert.ok(await service.session(bob.sessionToken), "the other administrator stays signed in");

    // Idempotent: revoking again is not an error.
    assert.deepEqual(await service.signout(amina.sessionToken), { signedOut: false });
  });
});
