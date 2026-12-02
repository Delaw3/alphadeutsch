import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  DEFAULT_ADMIN_TIME_OUT_MINUTES,
  MAX_ADMIN_TIME_OUT_MINUTES,
  MIN_ADMIN_TIME_OUT_MINUTES,
  adminTimeOutLabel,
  parseAdminTimeOutMinutes,
} = require("../build/admin/admin-timeout.js");

describe("admin background auto-lock configuration", () => {
  it("defaults to five minutes when ADMIN_TIME_OUT is missing or unusable", () => {
    assert.equal(DEFAULT_ADMIN_TIME_OUT_MINUTES, 5);
    assert.equal(parseAdminTimeOutMinutes(undefined), 5);
    assert.equal(parseAdminTimeOutMinutes(""), 5);
    assert.equal(parseAdminTimeOutMinutes("   "), 5);
    assert.equal(parseAdminTimeOutMinutes("nonsense"), 5);
    assert.equal(parseAdminTimeOutMinutes("0"), 5);
    assert.equal(parseAdminTimeOutMinutes("-5"), 5);
    assert.equal(parseAdminTimeOutMinutes("abc123"), 5);
  });

  it("accepts valid minute counts and clamps to the documented range", () => {
    assert.equal(MIN_ADMIN_TIME_OUT_MINUTES, 1);
    assert.equal(MAX_ADMIN_TIME_OUT_MINUTES, 1440);
    assert.equal(parseAdminTimeOutMinutes("1"), 1);
    assert.equal(parseAdminTimeOutMinutes("15"), 15);
    assert.equal(parseAdminTimeOutMinutes("1440"), 1440);
    assert.equal(parseAdminTimeOutMinutes("5.6"), 6);
    assert.equal(parseAdminTimeOutMinutes(String(MAX_ADMIN_TIME_OUT_MINUTES + 1)), 5);
  });

  it("formats the configured duration for the login and dashboard copy", () => {
    assert.equal(adminTimeOutLabel(1), "1 minute");
    assert.equal(adminTimeOutLabel(5), "5 minutes");
    assert.equal(adminTimeOutLabel(60), "1 hour");
    assert.equal(adminTimeOutLabel(90), "1 hour 30 minutes");
    assert.equal(adminTimeOutLabel(120), "2 hours");
    assert.equal(adminTimeOutLabel(61), "1 hour 1 minute");
  });
});
