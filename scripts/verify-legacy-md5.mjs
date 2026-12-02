#!/usr/bin/env node
/* global console, process */
/**
 * Legacy administrator hash — formula verification helper (READ-ONLY).
 *
 * Why this exists
 * ---------------
 * The existing PHP portal hashes administrator passwords into
 * `stud2022.killer` (32 hex characters for all five administrators), but its
 * source is not in this repository and no SQL routine/trigger references the
 * column. Guessing the formula would be unsafe, so this script lets the owner
 * prove it locally against one real account.
 *
 * What it does
 * ------------
 *   1. reads DB settings from `.env.local` (never from argv),
 *   2. asks for an administrator e-mail and password with a **masked** prompt,
 *   3. SELECTs that admin row (read-only) and computes a short list of candidate
 *      digests,
 *   4. prints ONLY the name of the candidate that matches (or "none").
 *
 * It never prints, logs or stores the password, the stored hash, or the digest.
 * It performs no INSERT/UPDATE/DELETE and no DDL.
 *
 * Usage
 * -----
 *   node scripts/verify-legacy-md5.mjs
 *   node scripts/verify-legacy-md5.mjs --allow-remote   # production DB, read-only
 *
 * Result handling
 * ---------------
 *   * A named "plain" match -> set ADMIN_LEGACY_MD5_LAYOUT=plain.
 *   * Any other match  -> report the label; the implementation only supports
 *                         plain / prefix / suffix and must not be extended by
 *                         guesswork.
 *   * "none"           -> obtain the portal's auth source or a known
 *                         plaintext/hash pair before enabling sign-in.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import readline from "node:readline";

const require = createRequire(import.meta.url);

function fail(message) {
  console.error(`\n\u2716 ${message}\n`);
  process.exit(1);
}

const envLocalPath = resolve(".env.local");
if (!existsSync(envLocalPath)) fail("Configuration error: .env.local not found.");

process.loadEnvFile(envLocalPath);

const host = process.env.DB_HOST?.trim();
const user = process.env.DB_USER?.trim();
const database = process.env.DB_NAME?.trim();
const port = Number(process.env.DB_PORT?.trim() ?? "3306");

if (!host || !user || !database) {
  fail("Configuration error: DB_HOST, DB_USER and DB_NAME must be set in .env.local.");
}

const allowRemote = process.argv.includes("--allow-remote");
const isLocal = host === "localhost" || host === "127.0.0.1";
if (!isLocal && !allowRemote) {
  fail(
    `Refusing to read a non-loopback host ('${host}') without --allow-remote. ` +
      "This script only runs SELECTs, but the guard keeps accidental remote use explicit.",
  );
}

const mysql = require("mysql2/promise");

const md5 = (value) => createHash("md5").update(value, "utf8").digest("hex");

/** Candidate formulas, in the order a PHP portal most plausibly uses them. */
function candidates(password, email, regNo) {
  const local = email.split("@")[0] ?? "";
  const fixedSalts = ["alphadeutsch", "alpha", "admin"];
  const list = [
    ["plain: md5(password)", md5(password)],
    ["trimmed: md5(trim(password))", md5(password.trim())],
    ["double: md5(md5(password))", md5(md5(password))],
    ["email-prefix: md5(email + password)", md5(`${email}${password}`)],
    ["email-suffix: md5(password + email)", md5(`${password}${email}`)],
    ["email-local-prefix: md5(localpart + password)", md5(`${local}${password}`)],
    ["email-local-suffix: md5(password + localpart)", md5(`${password}${local}`)],
    ["regno-prefix: md5(reg_no + password)", md5(`${regNo}${password}`)],
    ["regno-suffix: md5(password + reg_no)", md5(`${password}${regNo}`)],
  ];
  for (const salt of fixedSalts) {
    list.push([`fixed-salt-prefix: md5("${salt}" + password)`, md5(`${salt}${password}`)]);
    list.push([`fixed-salt-suffix: md5(password + "${salt}")`, md5(`${password}${salt}`)]);
  }
  return list;
}

/** Masked prompt: typed characters are never echoed to the terminal. */
function askHidden(question) {
  return new Promise((resolveAnswer) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin });
      rl.once("line", (line) => {
        rl.close();
        resolveAnswer(line);
      });
      return;
    }
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = function writeToOutput(text) {
      if (text.includes(question)) rl.output.write(question);
      else if (text.includes("\n")) rl.output.write("\n");
    };
    rl.question(question, (answer) => {
      rl.close();
      resolveAnswer(answer);
    });
  });
}

function askVisible(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolveAnswer) => {
    rl.question(question, (answer) => {
      rl.close();
      resolveAnswer(answer);
    });
  });
}

async function main() {
  console.log("Legacy administrator hash verification (read-only).\n");
  const email = (await askVisible("Administrator e-mail: ")).trim().toLowerCase();
  if (!email) fail("No e-mail entered.");
  const password = await askHidden("Administrator password (not echoed): ");
  if (!password) fail("No password entered.");

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password: process.env.DB_PASSWORD ?? "",
    database,
  });

  try {
    const [rows] = await connection.query(
      "SELECT id, killer, reg_no FROM stud2022 " +
        "WHERE LOWER(TRIM(email)) = ? AND adminlevel = 'Yes' LIMIT 1",
      [email],
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) fail("No administrator row matched that e-mail (adminlevel='Yes').");
    if (typeof row.killer !== "string" || !/^[0-9a-fA-F]{32}$/.test(row.killer)) {
      fail("That administrator's stored hash is empty or not a 32-hex digest; nothing to compare.");
    }

    const match = candidates(password, email, String(row.reg_no ?? "")).find(
      ([, digest]) => digest === row.killer.toLowerCase(),
    );

    if (!match) {
      console.log("\nNo candidate formula matched.\n");
      console.log("This does NOT mean the password is wrong. It means the portal derives the");
      console.log("hash from material this script does not have. To confirm the formula you need");
      console.log("one of the following, then re-run this script:");
      console.log("  1. the portal's authentication source (the code that writes `killer`), or");
      console.log("  2. the exact PHP snippet/algorithm used for administrator passwords, or");
      console.log("  3. a known password + its stored hash pair produced by the portal.");
      process.exit(2);
    }

    console.log(`\nMatch found: ${match[0]}\n`);
    if (match[0].startsWith("plain")) {
      console.log("Next step (after the owner approves enabling admin sign-in):");
      console.log("  ADMIN_LEGACY_MD5_LAYOUT=plain");
    } else {
      console.log("This match is NOT one of the two supported layouts (plain/prefix/suffix).");
      console.log("Report the label above so the implementation can be extended deliberately.");
    }
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error("Verification failed:", error.code ?? error.message);
  process.exit(1);
});
