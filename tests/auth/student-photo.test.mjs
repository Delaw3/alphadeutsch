import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
require("./preload.cjs");

const { STUDENT_PHOTO_BASES, normalizePhotoPath, photoCandidates } = require("../build/student-photo.js");

describe("student photo path safety", () => {
  it("accepts the shapes the legacy columns actually contain", () => {
    assert.equal(normalizePhotoPath("8461321659723948627.jpg"), "8461321659723948627.jpg");
    assert.equal(normalizePhotoPath("  uploads/1742a0b.png  "), "uploads/1742a0b.png");
    assert.equal(normalizePhotoPath(null), null);
    assert.equal(normalizePhotoPath(""), null);
    assert.equal(normalizePhotoPath("   "), null);
  });

  it("rejects anything that could leave the photo directory", () => {
    for (const value of [
      "../etc/passwd",
      "uploads/../../secret.jpg",
      "/etc/passwd",
      "//evil.example/x.jpg",
      "http://evil.example/x.jpg",
      "https://evil.example/x.jpg",
      "javascript:alert(1)",
      "file:///c:/secret.jpg",
      "my photo.jpg",
      "x.jpg?width=1",
      "x.jpg#frag",
      "a".repeat(201) + ".jpg",
    ]) {
      assert.equal(normalizePhotoPath(value), null, `should reject: ${value}`);
    }
  });

  it("only builds URLs on the configured portal bases", () => {
    const candidates = photoCandidates("8461321659723948627.jpg");
    assert.equal(candidates.length, STUDENT_PHOTO_BASES.length);
    for (const url of candidates) {
      assert.ok(
        url.startsWith("https://portal.alphadeutsch.com/"),
        `unexpected host in ${url}`,
      );
    }
    assert.equal(candidates[0], "https://portal.alphadeutsch.com/PROFILE_IMAGE/8461321659723948627.jpg");
    assert.equal(candidates[1], "https://portal.alphadeutsch.com/Upload/8461321659723948627.jpg");
  });

  it("honours STUDENT_PHOTO_BASE_URL first and de-duplicates", () => {
    const candidates = photoCandidates("x.jpg", { STUDENT_PHOTO_BASE_URL: "https://cdn.example/photos/" });
    assert.equal(candidates[0], "https://cdn.example/photos/x.jpg");
    assert.equal(new Set(candidates).size, candidates.length, "no duplicate URLs");
  });

  it("never returns a candidate for a hostile value", () => {
    assert.deepEqual(photoCandidates("../../etc/passwd"), []);
    assert.deepEqual(photoCandidates("http://evil.example/x.jpg"), []);
    assert.deepEqual(photoCandidates(null), []);
    assert.deepEqual(photoCandidates(""), []);
  });
});
