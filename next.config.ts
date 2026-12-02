import type { NextConfig } from "next";

/**
 * Build targets (all driven by `BUILD_TARGET`, so one codebase ships two apps
 * and the website without duplicating source):
 *
 *   1. unset        -> Vercel/web build (API routes intact, no admin routes).
 *   2. "mobile"     -> the STUDENT Android app static export (`out/`):
 *        - output: "export"        no server runtime in the bundle
 *        - trailingSlash: true     /home/ => home/index.html (needed by the WebView)
 *        - pageExtensions          drops ".ts" so the 15 api route handlers and
 *                                  `proxy.ts` are NOT built and cannot leak
 *                                  mysql2/server-only code into the bundle.
 *   3. "mobile-admin" -> the SEPARATE administrator app export (`out-admin/`):
 *        - pageExtensions ["admin.tsx"]  only `*.admin.tsx` route files exist in
 *          this build, so the student screens, the API handlers and `proxy.ts`
 *          are all invisible to it. The website build ignores the admin files
 *          for the same reason (it looks for `page.tsx`, never `page.admin.tsx`).
 *        - distDir "out-admin"  keeps the export next to, never on top of, the
 *          student's `out/` directory.
 *
 * NEXT_PUBLIC_API_BASE_URL is mandatory for both packaged apps: neither has a
 * same-origin API, so silently defaulting to localhost would ship a broken app.
 */
const buildTarget = process.env.BUILD_TARGET;
const isMobileExport = buildTarget === "mobile";
const isAdminExport = buildTarget === "mobile-admin";
const isStaticExport = isMobileExport || isAdminExport;

// The admin app is a static bundle, so its background auto-lock duration is
// compiled in. `ADMIN_TIME_OUT` is the single source in .env (minutes); the
// NEXT_PUBLIC_ alias is what the browser bundle can read. See
// `src/lib/admin/admin-timeout.ts` for parsing, clamping and the fallback.
const adminTimeOut =
  (process.env.ADMIN_TIME_OUT ?? process.env.NEXT_PUBLIC_ADMIN_TIME_OUT ?? "").trim() || "5";

// A packaged app has no same-origin API, so both mobile targets require an
// absolute host — but only when BUILDING. In development the admin target serves
// its own /api handlers, where same-origin ("") is the correct default.
if (isStaticExport && process.env.NODE_ENV !== "development" && !process.env.NEXT_PUBLIC_API_BASE_URL?.trim()) {
  throw new Error(
    `BUILD_TARGET=${buildTarget} requires NEXT_PUBLIC_API_BASE_URL (e.g. https://your-api-host). ` +
      "Refusing to build a bundle without an explicit API host.",
  );
}

const mobileConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  pageExtensions: ["tsx", "jsx", "js"],
};

const adminConfig: NextConfig = {
  // Local development (`npm run dev:admin`) serves the admin UI *and* its API so
  // the app can be exercised end-to-end against the local database on one origin.
  // In that mode `output` must be absent (export is build-only) and `.ts` is added
  // so the route handlers (and proxy.ts CORS middleware) are registered — without
  // it, only `*.admin.tsx` pages exist and /api/admin/* would 404 locally.
  // Production keeps the strict export (admin routes only), unchanged.
  ...(process.env.NODE_ENV === "development" ? {} : { output: "export" as const }),
  // Dev serves the admin UI and its API on the same origin. Page-style trailing
  // slashes must NOT apply to /api routes: Next would redirect
  // /api/... -> /api/.../ and the route handlers answer 404. The packaged
  // export still needs trailingSlash for Capacitor's static file paths.
  trailingSlash: process.env.NODE_ENV !== "development",
  pageExtensions:
    process.env.NODE_ENV === "development" ? ["admin.tsx", "ts"] : ["admin.tsx"],
  // Exports land in `out-admin/`; the dev server writes to its own private dir so
  // previews never mix with the packaged assets.
  distDir: process.env.NODE_ENV === "development" ? ".next-admin" : "out-admin",
};

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev overlay badge (the floating "N") sits on top of the auth screens'
  // footer note; it is development-only chrome, so it is off everywhere.
  devIndicators: false,
  env: {
    NEXT_PUBLIC_ADMIN_TIME_OUT: adminTimeOut,
  },
  ...(isMobileExport ? mobileConfig : {}),
  ...(isAdminExport ? adminConfig : {}),
};

export default nextConfig;
