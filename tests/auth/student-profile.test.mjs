import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const { normalizeStudentProfile } = require("../build/admin/student-profile.js");

const BASE = {
  name: "  John   Doe ",
  email: " JOHN@EXAMPLE.COM ",
  phone: "0803 123 4567",
  placeOfBirth: " Awka ",
  dob: "12/06/1995",
  status: "active",
};

describe("admin student profile validation", () => {
  it("normalises the editable fields and keeps the confirmed date format", () => {
    const result = normalizeStudentProfile(BASE);
    assert.deepEqual(result, {
      ok: true,
      value: {
        name: "John Doe",
        email: "john@example.com",
        phone: "0803 123 4567",
        placeOfBirth: "Awka",
        dob: "1995-06-12",
        status: "Active",
      },
    });
  });

  it("normalises known statuses and preserves an existing custom one", () => {
    assert.equal(normalizeStudentProfile({ ...BASE, status: "INACTIVE" }).value.status, "Inactive");
    assert.equal(normalizeStudentProfile({ ...BASE, status: "Graduated" }).value.status, "Graduated");
  });

  it("rejects missing or invalid identity fields", () => {
    assert.equal(normalizeStudentProfile(null).ok, false);
    assert.equal(normalizeStudentProfile({ ...BASE, name: "A" }).ok, false);
    assert.equal(normalizeStudentProfile({ ...BASE, email: "not-an-email" }).ok, false);
    assert.equal(normalizeStudentProfile({ ...BASE, phone: "abc" }).ok, false);
    assert.equal(normalizeStudentProfile({ ...BASE, dob: "31/02/1995" }).ok, false);
    assert.equal(normalizeStudentProfile({ ...BASE, status: "" }).ok, false);
  });

  it("allows an empty place of birth but enforces the column length", () => {
    assert.equal(normalizeStudentProfile({ ...BASE, placeOfBirth: "" }).ok, true);
    assert.equal(normalizeStudentProfile({ ...BASE, placeOfBirth: "x".repeat(101) }).ok, false);
  });
});
