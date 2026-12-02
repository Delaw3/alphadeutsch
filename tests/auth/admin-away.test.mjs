import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  ADMIN_AWAY_LIMIT_MS,
  ADMIN_AWAY_CLOCK_SKEW_MS,
  evaluateAdminGate,
  mergeAwayTimestamps,
  reauthRequiredAfterAway,
  remainingBeforeReauth,
} = require("../build/auth/admin-away.js");

const MIN = 60_000;
const T0 = 1_700_000_000_000;

describe("background auto-lock rule (default 5 minutes)", () => {
  it("is exactly five minutes", () => {
    assert.equal(ADMIN_AWAY_LIMIT_MS, 5 * MIN);
  });

  it("resumes the session when the return is under five minutes", () => {
    assert.equal(reauthRequiredAfterAway(T0, T0), false);
    assert.equal(reauthRequiredAfterAway(T0, T0 + 1), false);
    assert.equal(reauthRequiredAfterAway(T0, T0 + MIN), false);
    assert.equal(reauthRequiredAfterAway(T0, T0 + 4 * MIN + 59_999), false);
  });

  it("requires reauthentication at exactly five minutes and beyond", () => {
    assert.equal(reauthRequiredAfterAway(T0, T0 + 5 * MIN), true, "exactly 5 minutes must trigger");
    assert.equal(reauthRequiredAfterAway(T0, T0 + 5 * MIN + 1), true);
    assert.equal(reauthRequiredAfterAway(T0, T0 + 60 * MIN), true);
  });

  it("never requires reauthentication when the app never left the foreground", () => {
    assert.equal(reauthRequiredAfterAway(null, T0), false);
    assert.equal(reauthRequiredAfterAway(Number.NaN, T0), false);
  });

  it("fails safe when the stored timestamp is in the future", () => {
    assert.equal(reauthRequiredAfterAway(T0 + ADMIN_AWAY_CLOCK_SKEW_MS, T0), false, "small skew tolerated");
    assert.equal(reauthRequiredAfterAway(T0 + ADMIN_AWAY_CLOCK_SKEW_MS + 1, T0), true, "large skew refuses");
  });

  it("decides what the app may show", () => {
    assert.equal(evaluateAdminGate({ hasToken: false, leftAt: null, now: T0 }), "anonymous");
    assert.equal(evaluateAdminGate({ hasToken: false, leftAt: T0, now: T0 + 10 * MIN }), "anonymous");
    assert.equal(evaluateAdminGate({ hasToken: true, leftAt: null, now: T0 }), "authenticated");
    assert.equal(evaluateAdminGate({ hasToken: true, leftAt: T0, now: T0 + 4 * MIN }), "authenticated");
    assert.equal(evaluateAdminGate({ hasToken: true, leftAt: T0, now: T0 + 5 * MIN }), "reauth-required");
  });

  it("active use never triggers a reauthentication", () => {
    // No background event => no timestamp => the session stays usable all day.
    assert.equal(evaluateAdminGate({ hasToken: true, leftAt: null, now: T0 + 24 * 60 * MIN }), "authenticated");
  });

  it("uses the oldest persisted timestamp (survives process death, fails safe)", () => {
    assert.equal(mergeAwayTimestamps(null, T0, T0 - 1000), T0 - 1000);
    assert.equal(mergeAwayTimestamps(T0, null, undefined), T0);
    assert.equal(mergeAwayTimestamps(null, null), null);
    assert.equal(mergeAwayTimestamps(0, -5, Number.NaN), null, "invalid values are ignored");
    // A tampered newer mirror can never shorten the away period.
    const oldest = mergeAwayTimestamps(T0, T0 + 4 * MIN);
    assert.equal(reauthRequiredAfterAway(oldest, T0 + 5 * MIN), true);
  });

  it("reports the time left before a new login is required", () => {
    assert.equal(remainingBeforeReauth(null, T0), ADMIN_AWAY_LIMIT_MS);
    assert.equal(remainingBeforeReauth(T0, T0 + MIN), 4 * MIN);
    assert.equal(remainingBeforeReauth(T0, T0 + 9 * MIN), 0);
  });

  it("honours a configured auto-lock limit", () => {
    const TEN = 10 * MIN;
    assert.equal(reauthRequiredAfterAway(T0, T0 + 9 * MIN, TEN), false);
    assert.equal(reauthRequiredAfterAway(T0, T0 + TEN, TEN), true);
    assert.equal(
      evaluateAdminGate({ hasToken: true, leftAt: T0, now: T0 + 9 * MIN, limitMs: TEN }),
      "authenticated",
    );
    assert.equal(
      evaluateAdminGate({ hasToken: true, leftAt: T0, now: T0 + TEN, limitMs: TEN }),
      "reauth-required",
    );
    assert.equal(remainingBeforeReauth(T0, T0 + MIN, TEN), 9 * MIN);
    // A broken limit must never disable the lock: fall back to the 5-minute default.
    assert.equal(reauthRequiredAfterAway(T0, T0 + 5 * MIN, Number.NaN), true);
    assert.equal(reauthRequiredAfterAway(T0, T0 + 5 * MIN, 0), true);
  });
});
