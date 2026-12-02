import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  STUDENT_MAX_PAGE_SIZE,
  STUDENT_PAGE_SIZE,
  STUDENT_QUERY_MAX_LENGTH,
  likePattern,
  parseStudentQuery,
} = require("../build/admin/student-search.js");

describe("student directory query", () => {
  it("uses safe defaults when nothing is provided", () => {
    const query = parseStudentQuery({});
    assert.equal(query.q, "");
    assert.equal(query.like, null);
    assert.equal(query.limit, STUDENT_PAGE_SIZE);
    assert.equal(query.offset, 0);
  });

  it("trims the search term and lowercases the pattern", () => {
    const query = parseStudentQuery({ q: "  Amina  " });
    assert.equal(query.q, "Amina");
    assert.equal(query.like, "%amina%");
  });

  it("treats a whitespace-only term as no search", () => {
    const query = parseStudentQuery({ q: "   " });
    assert.equal(query.q, "");
    assert.equal(query.like, null);
  });

  it("caps the term length", () => {
    const long = "x".repeat(STUDENT_QUERY_MAX_LENGTH + 40);
    assert.equal(parseStudentQuery({ q: long }).q.length, STUDENT_QUERY_MAX_LENGTH);
  });

  it("escapes LIKE wildcards so a literal search stays literal", () => {
    assert.equal(likePattern("100%"), "%100\\%%");
    assert.equal(likePattern("a_b"), "%a\\_b%");
    assert.equal(likePattern("c\\d"), "%c\\\\d%");
    // The escaped pattern must not contain an unescaped wildcard from user input.
    assert.equal(likePattern("50%_off").replace(/\\[%_\\]/g, ""), "%50off%");
  });

  it("clamps limit and rejects malformed paging values", () => {
    assert.equal(parseStudentQuery({ limit: "10" }).limit, 10);
    assert.equal(parseStudentQuery({ limit: 500 }).limit, STUDENT_MAX_PAGE_SIZE);
    assert.equal(parseStudentQuery({ limit: 0 }).limit, STUDENT_PAGE_SIZE);
    assert.equal(parseStudentQuery({ limit: "-5" }).limit, STUDENT_PAGE_SIZE);
    assert.equal(parseStudentQuery({ limit: "abc" }).limit, STUDENT_PAGE_SIZE);

    assert.equal(parseStudentQuery({ offset: "60" }).offset, 60);
    assert.equal(parseStudentQuery({ offset: "-1" }).offset, 0);
    assert.equal(parseStudentQuery({ offset: "1; DROP TABLE stud2022" }).offset, 0);
    assert.equal(parseStudentQuery({ offset: 1.5 }).offset, 0);
  });

  it("never returns SQL text from user input", () => {
    const nasty = "'; DROP TABLE stud2022; --";
    const query = parseStudentQuery({ q: nasty });
    // Only a bound parameter is produced; the raw text survives as a value, not as SQL.
    assert.equal(query.like, `%'; drop table stud2022; --%`);
    assert.ok(!query.like.includes("%%"));
  });
});
