import "server-only";

import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-routes";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";
import { photoCandidates } from "@/lib/student-photo";

/**
 * GET /api/admin/students/[id]/photo
 *
 * Streams one student's passport photo to an authenticated administrator.
 *
 * Why a proxy instead of linking the portal: the image URL never reaches the
 * client, the portal does not have to allow hotlinking/CORS, and only an admin
 * token can read it. `photoCandidates()` (shared with the student route) rejects
 * absolute URLs, `..` and any non-filename characters, so the stored value cannot
 * be used to reach another host.
 *
 * The client fetches this with its Bearer token and turns the bytes into an
 * object URL (an `<img src>` cannot send an Authorization header).
 */

/** Largest photo accepted from the legacy portal (5 MB). */
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
/** Upstream fetch timeout; keeps the route inside the function budget. */
const UPSTREAM_TIMEOUT_MS = 8_000;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type PhotoContext = { params: Promise<{ id: string }> };

export const GET = withApiTiming<PhotoContext>(
  "GET /api/admin/students/[id]/photo",
  async (request, context) => {
    try {
      await requireAdmin(request);

      const rawId = (await context?.params)?.id;
      if (typeof rawId !== "string" || !/^\d{1,9}$/.test(rawId)) {
        return NextResponse.json({ error: "Photo is unavailable." }, { status: 404 });
      }

      const pool = getPool();
      const [[row]] = await pool.query<(RowDataPacket & { ProfileImage: string | null })[]>(
        "SELECT ProfileImage FROM stud2022 WHERE id = ? LIMIT 1",
        [Number(rawId)],
      );

      const candidates = photoCandidates(row?.ProfileImage ?? null);
      if (candidates.length === 0) {
        return NextResponse.json({ error: "No photo on file." }, { status: 404 });
      }

      for (const url of candidates) {
        let upstream: Response;
        try {
          upstream = await fetch(url, {
            cache: "no-store",
            redirect: "follow",
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          });
        } catch {
          continue; // try the next candidate base
        }
        if (!upstream.ok) continue;

        const contentType = (upstream.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
        if (!ALLOWED_TYPES.includes(contentType)) continue;

        const buffer = new Uint8Array(await upstream.arrayBuffer());
        if (buffer.byteLength === 0 || buffer.byteLength > MAX_PHOTO_BYTES) continue;

        return new NextResponse(buffer, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(buffer.byteLength),
            "Cache-Control": "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      return NextResponse.json({ error: "Photo is unavailable." }, { status: 404 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);
