import "server-only";

import { NextResponse } from "next/server";

import { getPool } from "@/lib/db";
import { logAuthRejection, logUnexpectedError } from "@/lib/monitoring/perf";

import { AuthError, unauthorized } from "./auth-errors";
import { AdminService, type PublicAdmin } from "./admin-service";
import { readAdminSessionTtlMs } from "./admin-sessions";
import { MySqlAdminSessionStore } from "./mysql-admin-sessions";
import { MySqlAdminStore } from "./mysql-admins";

/**
 * Wiring for the /api/admin/* routes.
 *
 * Deliberately independent of `auth-routes.ts` (student auth): a bug or config
 * change in one never alters the other's behaviour. Both use the same pooled
 * MySQL connection and the same timing/redaction helpers.
 */

const pool = getPool();

export const adminService = new AdminService({
  admins: new MySqlAdminStore(pool),
  sessions: new MySqlAdminSessionStore(pool),
  sessionTtlMs: readAdminSessionTtlMs(),
});

/** Bearer ONLY: the admin app never sends cookies, so no cookie path exists here. */
export function readAdminBearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, ...rest] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer") return null;
  const token = rest.join(" ").trim();
  return token.length >= 32 ? token : null;
}

export function adminClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return "unknown";
}

export type AuthenticatedAdmin = {
  token: string;
  admin: PublicAdmin;
  expiresAt: number;
};

/**
 * Server-side authorization for every protected admin endpoint.
 * Resolves the administrator from the session token AND re-checks
 * `adminlevel='Yes'`/`status='Active'` in the database on each call.
 */
export async function requireAdmin(request: Request): Promise<AuthenticatedAdmin> {
  const token = readAdminBearer(request);
  if (!token) throw unauthorized("Administrator sign-in required.");
  const result = await adminService.session(token);
  return { token, admin: result.admin, expiresAt: result.expiresAt };
}

export function adminErrorResponse(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    logAuthRejection({ code: error.code, status: error.status });
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  logUnexpectedError(error);
  return NextResponse.json({ error: "Account service is unavailable." }, { status: 500 });
}
