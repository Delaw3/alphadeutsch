import "server-only";

import { NextResponse } from "next/server";

import { adminClientIp, adminErrorResponse, adminService } from "@/lib/auth/admin-routes";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * POST /api/admin/auth/signin
 *
 * The only public admin endpoint. Verifies an existing administrator from
 * `stud2022` and returns an opaque bearer token. No sign-up, no registration,
 * no account creation. The response never contains a password hash.
 */
export const POST = withApiTiming("POST /api/admin/auth/signin", async (request: Request) => {
  try {
    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      password?: unknown;
    } | null;
    const result = await adminService.signin({
      email: body?.email,
      password: body?.password,
      clientIp: adminClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json(
      {
        sessionToken: result.sessionToken,
        expiresAt: result.expiresAt,
        admin: result.admin,
      },
      { status: 200 },
    );
  } catch (error) {
    return adminErrorResponse(error);
  }
});
