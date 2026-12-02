#!/usr/bin/env node
/* global console, process */
/**
 * Admin mobile build: produces the static bundle for the SEPARATE admin APK.
 *
 * Isolation:
 *   - never touches `out/` (the student bundle) or `android/` (the student app),
 *   - exports only `*.admin.tsx` routes into `out-admin/`,
 *   - copies the result into `android-admin/app/src/main/assets/public` and
 *     writes that project's `capacitor.config.json`.
 *
 * The admin APK is built from `android-admin/` (applicationId
 * com.alphadeutsch.admin) and can be installed alongside the student APK.
 *
 * Usage:
 *   NEXT_PUBLIC_API_BASE_URL=https://alphadeutsch.vercel.app npm run build:mobile:admin
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, "..");
const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").trim();

const OUT_DIR = join(root, "out-admin");
const DEV_DIST = join(root, ".next-admin");
const ANDROID_DIR = join(root, "android-admin");
const ASSETS_DIR = join(ANDROID_DIR, "app", "src", "main", "assets");
const PUBLIC_DIR = join(ASSETS_DIR, "public");

const APP_ID = "com.alphadeutsch.admin";
const APP_NAME = "Alpha Deutsch Admin";

function fail(message) {
  console.error(`\n\u2716 ${message}\n`);
  process.exit(1);
}

if (!apiBase) {
  fail(
    "NEXT_PUBLIC_API_BASE_URL is required for the admin mobile build.\n" +
      "  Example: NEXT_PUBLIC_API_BASE_URL=https://alphadeutsch.vercel.app npm run build:mobile:admin",
  );
}
if (!/^https?:\/\/[^/]+/i.test(apiBase)) {
  fail(`NEXT_PUBLIC_API_BASE_URL must be an absolute http(s) URL; got "${apiBase}".`);
}
if (!existsSync(ANDROID_DIR)) {
  fail("android-admin/ is missing. It must exist before the admin assets can be staged.");
}

// A stale export or dev dist would silently mix old pages into the APK.
for (const dir of [OUT_DIR, DEV_DIST]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}

// Next regenerates route types per build, but `tsconfig.json` includes BOTH
// `.next/types` (build) and `.next/dev/types` (dev). Those two describe the
// student route set, which would fail type-checking against the admin-only route
// table. They are generated caches, so they are dropped before this build; the
// student build/dev regenerates its own.
for (const dir of [join(root, ".next", "types"), join(root, ".next", "dev", "types")]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}

const env = {
  ...process.env,
  BUILD_TARGET: "mobile-admin",
  NEXT_PUBLIC_BUILD_TARGET: "android-admin",
  NEXT_PUBLIC_API_BASE_URL: apiBase,
};

const nextBin = require.resolve("next/dist/bin/next");
const result = spawnSync(process.execPath, [nextBin, "build"], { cwd: root, env, stdio: "inherit" });
if (result.status !== 0) fail(`next build failed (exit code ${result.status}).`);

if (!existsSync(OUT_DIR)) fail("next build finished but out-admin/ does not exist.");

// ---------------------------------------------------------------- verification
const swPath = join(OUT_DIR, "sw.js");
if (existsSync(swPath)) rmSync(swPath, { force: true });

if (existsSync(join(OUT_DIR, "api"))) fail("out-admin/api exists: route handlers leaked into the export.");

const required = [
  "index.html",
  join("login", "index.html"),
  join("dashboard", "index.html"),
  join("students", "index.html"),
  join("courses", "index.html"),
  join("results", "index.html"),
  join("more", "index.html"),
  join("users", "index.html"),
];
for (const file of required) {
  if (!existsSync(join(OUT_DIR, file))) fail(`expected ${file} in the admin export (entry/route missing).`);
}

// Nothing from the student app may ship inside the admin bundle.
// (`courses` is NOT in this list: the admin app has its own /courses screen.)
const forbiddenRoutes = ["sign-in", "sign-up", "home", "learning", "result", "register", "pay", "profile", "my-courses", "student-setup", "verify-email", "forgot-password"];
const leaked = forbiddenRoutes.filter((route) => existsSync(join(OUT_DIR, route)));
if (leaked.length > 0) fail(`student routes leaked into the admin export: ${leaked.join(", ")}`);

function walk(dir, visit) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, visit);
    else visit(path);
  }
}

let htmlFiles = 0;
const serverCodeHits = [];
walk(OUT_DIR, (path) => {
  if (path.endsWith(".html")) htmlFiles += 1;
  if (path.endsWith(".js") && readFileSync(path, "utf8").includes("mysql2")) serverCodeHits.push(path);
});
if (serverCodeHits.length > 0) fail(`server-only code found in the bundle: ${serverCodeHits.length} file(s).`);

// ------------------------------------------------------------- stage the assets
mkdirSync(ASSETS_DIR, { recursive: true });
if (existsSync(PUBLIC_DIR)) rmSync(PUBLIC_DIR, { recursive: true, force: true });
cpSync(OUT_DIR, PUBLIC_DIR, { recursive: true });

// Capacitor reads this at runtime; `webDir` is documentary (the assets are
// already in the APK), the plugin set is unchanged from the student app.
const capacitorConfig = {
  appId: APP_ID,
  appName: APP_NAME,
  webDir: "out-admin",
  server: { androidScheme: "https" },
  android: { allowMixedContent: false, backgroundColor: "#0a0e17" },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: "#0a0e17",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0a0e17",
      overlaysWebView: false,
    },
  },
};
writeFileSync(join(ASSETS_DIR, "capacitor.config.json"), `${JSON.stringify(capacitorConfig, null, "\t")}\n`, "utf8");

console.log("\n\u2714 admin mobile export staged");
console.log(`  api base   : ${apiBase}`);
console.log(`  export     : ${OUT_DIR}`);
console.log(`  assets     : ${PUBLIC_DIR}`);
console.log(`  app id     : ${APP_ID}`);
console.log(`  html files : ${htmlFiles}`);
console.log("  out/api    : absent");
console.log("  student    : not present");
console.log("\nNext: cd android-admin && ./gradlew assembleDebug\n");

