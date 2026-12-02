import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const {
  RESULT_UPLOAD_MAX_BYTES,
  RESULT_UPLOAD_MAX_LABEL,
  formatFileSize,
  isAllowedResultMime,
  normalizeExamDate,
  normalizeResultTitle,
  resultFileExtension,
  resultTitleFromFileName,
  sanitizeResultFileName,
} = require("../build/admin/result-upload.js");

describe("admin result document rules", () => {
  it("accepts only the four previewable document types", () => {
    assert.equal(RESULT_UPLOAD_MAX_BYTES, 4 * 1024 * 1024);
    assert.equal(RESULT_UPLOAD_MAX_LABEL, "4 MB");
    for (const mime of ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/png; charset=binary"]) {
      assert.equal(isAllowedResultMime(mime), true, mime);
    }
    for (const mime of ["text/html", "image/svg+xml", "application/zip", "", null]) {
      assert.equal(isAllowedResultMime(mime), false, String(mime));
    }
  });

  it("strips paths and unsafe filename characters", () => {
    assert.equal(sanitizeResultFileName("../../evil.pdf"), "evil.pdf");
    assert.equal(sanitizeResultFileName("C:\\scan\\result.PNG"), "result.PNG");
    assert.equal(sanitizeResultFileName('bad<>:"|?*.pdf'), "bad_______.pdf");
    assert.equal(sanitizeResultFileName(""), "result");
    assert.equal(sanitizeResultFileName("x".repeat(300)).length, 180);
  });

  it("builds a useful default title and normalises an explicit one", () => {
    assert.equal(resultTitleFromFileName("B1-result-slip_2026.pdf"), "B1 result slip 2026");
    assert.equal(resultTitleFromFileName(".pdf"), "Result");
    assert.equal(normalizeResultTitle("  My   result  "), "My result");
    assert.equal(normalizeResultTitle(""), null);
    assert.equal(normalizeResultTitle(null), null);
  });

  it("accepts a valid optional exam date and rejects a typo", () => {
    assert.deepEqual(normalizeExamDate(""), { ok: true, value: null });
    assert.deepEqual(normalizeExamDate(null), { ok: true, value: null });
    assert.deepEqual(normalizeExamDate("2026-06-12"), { ok: true, value: "2026-06-12" });
    assert.deepEqual(normalizeExamDate("12/06/2026"), { ok: true, value: "2026-06-12" });
    assert.deepEqual(normalizeExamDate("31/02/2026"), { ok: false });
  });

  it("formats sizes and derives safe download extensions", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(2048), "2 KB");
    assert.equal(formatFileSize(2 * 1024 * 1024), "2.0 MB");
    assert.equal(resultFileExtension("application/pdf"), "pdf");
    assert.equal(resultFileExtension("image/jpeg"), "jpg");
    assert.equal(resultFileExtension("image/png; charset=binary"), "png");
    assert.equal(resultFileExtension("text/html"), "bin");
  });
});
