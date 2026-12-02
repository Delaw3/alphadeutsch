import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  USER_MAX_PAGE_SIZE,
  USER_PAGE_SIZE,
  USER_QUERY_MAX_LENGTH,
  parseUserFilter,
  parseUserQuery,
  userFilterClause,
} = require("../build/admin/user-search.js");

describe("app-user directory query", () => {
  it("defaults to all accounts, safe paging, no search", () => {
    const query = parseUserQuery({});
    assert.equal(query.q, "");
    assert.equal(query.like, null);
    assert.equal(query.filter, "all");
    assert.equal(query.limit, USER_PAGE_SIZE);
    assert.equal(query.offset, 0);
  });

  it("accepts only the four known filters", () => {
    for (const value of ["all", "students", "pending", "not-students"]) {
      assert.equal(parseUserFilter(value), value);
    }
    for (const value of [null, undefined, "", "STUDENTS", "admins", "student", "1; DROP TABLE users"]) {
      assert.equal(parseUserFilter(value), "all", `should fall back for: ${String(value)}`);
    }
  });

  it("builds fixed SQL clauses per filter (never from user text)", () => {
    assert.equal(userFilterClause("all"), "");
    assert.equal(userFilterClause("students"), "u.stud2022_id IS NOT NULL");
    assert.equal(
      userFilterClause("pending"),
      "u.stud2022_id IS NULL AND LOWER(TRIM(u.role)) = 'student'",
    );
    assert.equal(
      userFilterClause("not-students"),
      "u.stud2022_id IS NULL AND LOWER(TRIM(u.role)) <> 'student'",
    );
  });

  it("escapes the search term and caps its length", () => {
    assert.equal(parseUserQuery({ q: "  AMINA " }).like, "%amina%");
    assert.equal(parseUserQuery({ q: "100%" }).like, "%100\\%%");
    assert.equal(
      parseUserQuery({ q: "x".repeat(USER_QUERY_MAX_LENGTH + 20) }).q.length,
      USER_QUERY_MAX_LENGTH,
    );
    assert.equal(parseUserQuery({ q: "   " }).like, null);
  });

  it("clamps paging values", () => {
    assert.equal(parseUserQuery({ limit: "12" }).limit, 12);
    assert.equal(parseUserQuery({ limit: 900 }).limit, USER_MAX_PAGE_SIZE);
    assert.equal(parseUserQuery({ limit: "0" }).limit, USER_PAGE_SIZE);
    assert.equal(parseUserQuery({ offset: "30" }).offset, 30);
    assert.equal(parseUserQuery({ offset: "-3" }).offset, 0);
    assert.equal(parseUserQuery({ offset: "1.5" }).offset, 0);
    assert.equal(parseUserQuery({ offset: "abc" }).offset, 0);
  });
});
