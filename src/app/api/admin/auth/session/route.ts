import "server-only";

import { NextResponse } from "next/server";

import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET /api/admin/auth/session
 *
 * Protected identity probe used by the admin app on every launch/resume.
 * Answers 401 for a missing, invalid, expired or revoked token and for an
 * administrator whose `adminlevel`/`status` is no longer eligible.
 */
export const GET = withApiTiming("GET /api/admin/auth/session", async (request: Request) => {
  try {
    const { admin, expiresAt } = await requireAdmin(request);
    return NextResponse.json({ admin, expiresAt }, { status: 200 });
  } catch (error) {
    return adminErrorResponse(error);
  }
});
