import "server-only";

import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { resultFileExtension } from "@/lib/admin/result-upload";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { AuthError } from "@/lib/auth/auth-errors";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET /api/admin/students/[id]/results/[resultId]/file
 *
 * Streams one uploaded result document to an authenticated administrator. The
 * bytes never go through a public URL; the client turns the response into an
 * object URL for the preview and revokes it on close.
 */

type ResultFileContext = { params: Promise<{ id: string; resultId: string }> };

type ResultFileRow = RowDataPacket & {
  file_name: string;
  mime_type: string;
  file_size: number;
  file_data: Buffer | Uint8Array;
};

function parseId(raw: string | undefined): number | null {
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function notFound(): AuthError {
  return new AuthError("not-found", 404, "Result file not found.");
}

export const GET = withApiTiming<ResultFileContext>(
  "GET /api/admin/students/[id]/results/[resultId]/file",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const params = await context?.params;
      const studentId = parseId(params?.id);
      const resultId = parseId(params?.resultId);
      if (!studentId || !resultId) throw notFound();

      const pool = getPool();
      const [[row]] = await pool.query<ResultFileRow[]>(
        "SELECT file_name, mime_type, file_size, file_data FROM result_uploads WHERE id = ? AND student_id = ? LIMIT 1",
        [resultId, studentId],
      );
      if (!row) throw notFound();

      const bytes = new Uint8Array(row.file_data);
      const mimeType = (row.mime_type || "application/octet-stream").split(";")[0]!.trim();
      const extension = resultFileExtension(mimeType);
      const downloadName = `result-${resultId}.${extension}`;

      return new NextResponse(bytes, {
        status: 200,
        headers: {
          "Content-Type": mimeType,
          "Content-Length": String(bytes.byteLength),
          "Content-Disposition": `inline; filename="${downloadName}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);
