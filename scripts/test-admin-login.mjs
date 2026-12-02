#!/usr/bin/env node
/* global console, process, fetch */
/**
 * LOCAL admin authentication test — runs against http://localhost only.
 *
 * Verifies, in order:
 *   1. first sign-in with the existing legacy password -> 200 (triggers MD5->bcrypt)
 *   2. second sign-in                                  -> 200 (bcrypt path)
 *   3. session probe with the issued token             -> 200 (server-resolved identity)
 *   4. wrong password                                  -> 401 invalid-credentials
 *   5. one more correct sign-in                        -> 200 (clears the failure counter)
 *   6. a student account                               -> 401 (never an administrator)
 *   7. logout                                          -> signedOut: true
 *   8. the revoked token                               -> 401
 *   9. a second session of the same admin              -> 200 (revocation is per token)
 *
 * Secrets: the password is read from a masked prompt (never argv/env, so it stays
 * out of shell history). Tokens live in memory only and are never printed.
 * E-mails are masked. The script refuses any non-local target and non-local DB.
 *
 * Usage:
 *   node scripts/test-admin-login.mjs --email <administrator e-mail>
 *   ADMIN_TEST_EMAIL=<administrator e-mail> node scripts/test-admin-login.mjs
 */
process.loadEnvFile(".env.local");

import mysql from "mysql2/promise";
import readline from "node:readline";

const target = (process.env.ADMIN_TEST_TARGET || "http://localhost:3000").replace(/\/+$/, "");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(target)) {
  console.error(`ABORT: refusing non-local target "${target}". This script is localhost-only.`);
  process.exit(2);
}
if (!["localhost", "127.0.0.1", "::1"].includes((process.env.DB_HOST || "").trim())) {
  console.error("ABORT: DB_HOST is not localhost. Refusing to read a student sample.");
  process.exit(2);
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const maskEmail = (email) => {
  const [local = "?", domain = "?"] = String(email || "").split("@");
  return `${local.slice(0, 1)}***@${domain}`;
};

function askVisible(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    }),
  );
}

function askHidden(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin });
      rl.once("line", (line) => {
        rl.close();
        resolve(line);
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
      resolve(answer);
    });
  });
}

async function call(path, options = {}) {
  const { method = "GET", token, body } = options;
  const response = await fetch(`${target}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "follow",
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  return { status: response.status, payload };
}

const results = [];
function check(label, ok, detail = "") {
  results.push({ label, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  -  ${detail}` : ""}`);
}

async function readStudentEmail() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,
  });
  try {
    const [rows] = await connection.query(
      "SELECT email FROM users WHERE role IN ('student','user') AND password_hash IS NOT NULL LIMIT 1",
    );
    return rows[0]?.email ?? null;
  } finally {
    await connection.end();
  }
}

(async () => {
  // Credential-free mode: exercises the public perimeter only (no password, no
  // tokens issued). Useful for a quick wiring/authorization check.
  if (process.argv.includes("--public-only")) {
    console.log(`\nTarget : ${target}\nMode   : public checks only (no credentials used)\n`);

    const noToken = await call("/api/admin/auth/session/");
    check(
      "A. protected endpoint rejects a request without a token",
      noToken.status === 401,
      `HTTP ${noToken.status} ${noToken.payload?.code ?? ""}`,
    );

    const noTokenOut = await call("/api/admin/auth/signout/", { method: "POST" });
    check(
      "B. signout without a token is a harmless no-op",
      noTokenOut.status === 200 && noTokenOut.payload?.signedOut === false,
      `HTTP ${noTokenOut.status}`,
    );

    const unknown = await call("/api/admin/auth/signin/", {
      method: "POST",
      body: { email: "nobody-local-test@example.invalid", password: "irrelevant-1" },
    });
    check(
      "C. unknown account is rejected generically",
      unknown.status === 401 && unknown.payload?.code === "invalid-credentials",
      `HTTP ${unknown.status} ${unknown.payload?.code ?? ""}`,
    );

    const studentEmail = await readStudentEmail();
    if (studentEmail) {
      const studentAttempt = await call("/api/admin/auth/signin/", {
        method: "POST",
        body: { email: studentEmail, password: "not-an-admin-password" },
      });
      check(
        `D. student account ${maskEmail(studentEmail)} cannot sign in as an administrator`,
        studentAttempt.status === 401 && studentAttempt.payload?.code === "invalid-credentials",
        `HTTP ${studentAttempt.status} ${studentAttempt.payload?.code ?? ""}`,
      );
    } else {
      check("D. student account cannot sign in as an administrator", false, "no student account with a password found");
    }

    const failedPublic = results.filter((result) => !result.ok).length;
    console.log(`\n${results.length - failedPublic}/${results.length} checks passed.`);
    process.exit(failedPublic === 0 ? 0 : 1);
  }

  const email = (
    argValue("--email") ||
    process.env.ADMIN_TEST_EMAIL ||
    (await askVisible("Administrator e-mail: "))
  ).trim();
  if (!email) {
    console.error("No administrator e-mail provided.");
    process.exit(2);
  }
  const password = await askHidden("Administrator password (not echoed): ");
  if (!password) {
    console.error("No password provided.");
    process.exit(2);
  }

  console.log(`\nTarget : ${target}`);
  console.log(`Account: ${maskEmail(email)}\n`);

  const first = await call("/api/admin/auth/signin/", { method: "POST", body: { email, password } });
  const firstToken = first.payload?.sessionToken ?? null;
  check(
    "1. first sign-in with the legacy password",
    first.status === 200 && Boolean(firstToken),
    `HTTP ${first.status}${first.payload?.code ? ` ${first.payload.code}` : ""}`,
  );
  if (!firstToken) {
    console.error("\nCannot continue without a token (wrong password, migration disabled, or lockout).");
    console.error("Check the password before re-running: each failed run adds one failed attempt.");
    process.exit(1);
  }
  if (first.payload?.admin) {
    console.log(`      role=${first.payload.admin.role} id=${first.payload.admin.id}`);
  }

  const second = await call("/api/admin/auth/signin/", { method: "POST", body: { email, password } });
  const secondToken = second.payload?.sessionToken ?? null;
  check("2. second sign-in (bcrypt path)", second.status === 200 && Boolean(secondToken), `HTTP ${second.status}`);

  const probe = await call("/api/admin/auth/session/", { token: firstToken });
  check(
    "3. session probe returns the server-resolved identity",
    probe.status === 200 && probe.payload?.admin?.email === email,
    `HTTP ${probe.status} role=${probe.payload?.admin?.role ?? "?"}`,
  );

  const wrong = await call("/api/admin/auth/signin/", {
    method: "POST",
    body: { email, password: `${password}-wrong` },
  });
  check(
    "4. incorrect password is rejected",
    wrong.status === 401 && wrong.payload?.code === "invalid-credentials",
    `HTTP ${wrong.status} ${wrong.payload?.code ?? ""}`,
  );

  const again = await call("/api/admin/auth/signin/", { method: "POST", body: { email, password } });
  check("5. correct sign-in clears the failure counter", again.status === 200, `HTTP ${again.status}`);

  const studentEmail = await readStudentEmail();
  if (studentEmail) {
    const studentAttempt = await call("/api/admin/auth/signin/", {
      method: "POST",
      body: { email: studentEmail, password: `${password}-student` },
    });
    check(
      `6. student account ${maskEmail(studentEmail)} cannot sign in`,
      studentAttempt.status === 401 && studentAttempt.payload?.code === "invalid-credentials",
      `HTTP ${studentAttempt.status} ${studentAttempt.payload?.code ?? ""}`,
    );
  } else {
    check("6. student account cannot sign in", false, "no student account with a password found locally");
  }

  const logout = await call("/api/admin/auth/signout/", { method: "POST", token: firstToken });
  check("7. logout revokes the session", logout.status === 200 && logout.payload?.signedOut === true, `HTTP ${logout.status}`);

  const afterLogout = await call("/api/admin/auth/session/", { token: firstToken });
  check("8. revoked token is rejected", afterLogout.status === 401, `HTTP ${afterLogout.status}`);

  const stillValid = await call("/api/admin/auth/session/", { token: secondToken });
  check(
    "9. the admin's other session still works (revocation is per token)",
    stillValid.status === 200,
    `HTTP ${stillValid.status}`,
  );
  if (secondToken) await call("/api/admin/auth/signout/", { method: "POST", token: secondToken });

  const failed = results.filter((result) => !result.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed.`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((error) => {
  console.error("TEST ERROR:", error?.code || error?.message || error);
  process.exit(1);
});
