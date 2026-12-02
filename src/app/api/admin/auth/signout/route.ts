import "server-only";

import { NextResponse } from "next/server";

import { adminErrorResponse, adminService, readAdminBearer } from "@/lib/auth/admin-routes";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * POST /api/admin/auth/signout
 *
 * Revokes exactly the presented administrator token. Student sessions and other
 * administrators' sessions are never touched. Idempotent: an unknown or already
 * revoked token answers `{ signedOut: false }` rather than an error.
 */
export const POST = withApiTiming("POST /api/admin/auth/signout", async (request: Request) => {
  try {
    const result = await adminService.signout(readAdminBearer(request));
    return NextResponse.json({ signedOut: result.signedOut }, { status: 200 });
  } catch (error) {
    return adminErrorResponse(error);
  }
});
