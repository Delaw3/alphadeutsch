#!/usr/bin/env node
/* global console, process */
/**
 * Local preview of the admin app in a browser (no Android build).
 *
 * Runs `next dev` with BUILD_TARGET=mobile-admin so only `*.admin.tsx` routes
 * exist — the student screens are not served by this process at all.
 *
 * The admin dev target also serves its own /api/** handlers, so the preview talks
 * to the LOCAL database on the SAME origin. That default matters: if the app
 * called the hosted API from http://localhost:3000 the browser would block it,
 * because the API only allows https://alphadeutsch.vercel.app and the Capacitor
 * origins (never http://localhost:*), which surfaces as "Network unavailable".
 *
 * Usage:
 *   npm run dev:admin                                  # same-origin, local DB
 *   ADMIN_DEV_API_BASE=https://host npm run dev:admin   # deliberate override
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");

const port = (process.env.PORT ?? "3000").trim() || "3000";
// Empty string = relative URLs = same origin. This deliberately overrides
// NEXT_PUBLIC_API_BASE_URL from .env.local for the local preview.
const apiBase = (process.env.ADMIN_DEV_API_BASE ?? "").trim();

/**
 * Next rewrites `next-env.d.ts` (and appends its type dirs to `tsconfig.json`)
 * for whichever app it is serving, which would leave the STUDENT type graph
 * broken after an admin preview. Snapshot both files and restore them on exit.
 */
const GENERATED_CONFIG = ["next-env.d.ts", "tsconfig.json"];
const backupDir = join(tmpdir(), `alphadeutsch-admin-dev-${process.pid}`);
mkdirSync(backupDir, { recursive: true });
const backedUp = [];
for (const file of GENERATED_CONFIG) {
  const source = join(root, file);
  if (!existsSync(source)) continue;
  copyFileSync(source, join(backupDir, file));
  backedUp.push(file);
}

const restore = () => {
  for (const file of backedUp) {
    try {
      copyFileSync(join(backupDir, file), join(root, file));
    } catch {
      /* ignore: best effort on exit */
    }
  }
  rmSync(backupDir, { recursive: true, force: true });
};

console.log(
  apiBase
    ? `\u2139  API base (explicit override): ${apiBase}`
    : `\u2139  API base: same-origin http://localhost:${port} (local database)`,
);

const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, "dev", "-p", port], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, BUILD_TARGET: "mobile-admin", NEXT_PUBLIC_API_BASE_URL: apiBase },
});

let exiting = false;
const shutdown = (signal) => {
  if (exiting) return;
  exiting = true;
  if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  restore();
  process.exit(0);
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("exit", restore);

child.on("exit", (code) => {
  restore();
  process.exit(code ?? 0);
});
