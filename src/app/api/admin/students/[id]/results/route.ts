import "server-only";

import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import {
  RESULT_SELECT_FIELDS,
  mapResultRow,
  type StoredResultRow,
} from "@/lib/admin/result-document";
import {
  RESULT_UPLOAD_MAX_BYTES,
  RESULT_UPLOAD_MAX_LABEL,
  isAllowedResultMime,
  normalizeExamDate,
  normalizeResultTitle,
  resultTitleFromFileName,
  sanitizeResultFileName,
} from "@/lib/admin/result-upload";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { AuthError } from "@/lib/auth/auth-errors";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET  /api/admin/students/[id]/results — uploaded result documents (metadata)
 * POST /api/admin/students/[id]/results — multipart upload of one document
 *
 * The legacy `results` table (structured scores) is untouched. These are
 * scanned slips/PDFs stored in `result_uploads`; only metadata leaves the
 * server here. The bytes are streamed separately by the protected file route.
 */

type StudentResultsContext = { params: Promise<{ id: string }> };
type ResultRow = RowDataPacket & StoredResultRow;

function parseId(raw: string | undefined): number | null {
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function notFound(): AuthError {
  return new AuthError("not-found", 404, "Student not found.");
}

function invalid(message: string): AuthError {
  return new AuthError("invalid-input", 400, message);
}

async function requireStudent(id: number): Promise<void> {
  const pool = getPool();
  const [[row]] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM stud2022 WHERE id = ? LIMIT 1",
    [id],
  );
  if (!row) throw notFound();
}

async function readResult(id: number): Promise<StoredResultRow> {
  const pool = getPool();
  const [[row]] = await pool.query<ResultRow[]>(
    `SELECT ${RESULT_SELECT_FIELDS} FROM result_uploads WHERE id = ? LIMIT 1`,
    [id],
  );
  if (!row) throw new AuthError("store-error", 500, "The uploaded result could not be read.");
  return row;
}

export const GET = withApiTiming<StudentResultsContext>(
  "GET /api/admin/students/[id]/results",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const id = parseId((await context?.params)?.id);
      if (!id) throw notFound();
      await requireStudent(id);

      const pool = getPool();
      const [rows] = await pool.query<ResultRow[]>(
        `SELECT ${RESULT_SELECT_FIELDS} FROM result_uploads WHERE student_id = ? ORDER BY created_at DESC, id DESC`,
        [id],
      );

      return NextResponse.json({ results: (rows as ResultRow[]).map(mapResultRow) }, { status: 200 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);

export const POST = withApiTiming<StudentResultsContext>(
  "POST /api/admin/students/[id]/results",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const id = parseId((await context?.params)?.id);
      if (!id) throw notFound();
      await requireStudent(id);

      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        throw invalid("The upload could not be read. Choose the file again.");
      }

      const file = form.get("file");
      if (!(file instanceof File)) throw invalid("Choose a result file to upload.");

      const mimeType = (file.type || "").split(";")[0]!.trim().toLowerCase();
      if (!isAllowedResultMime(mimeType)) {
        throw new AuthError(
          "unsupported-media-type",
          415,
          "Upload a PDF, JPG, PNG or WebP result file.",
        );
      }
      if (file.size <= 0) throw invalid("The selected file is empty.");
      if (file.size > RESULT_UPLOAD_MAX_BYTES) {
        throw new AuthError(
          "payload-too-large",
          413,
          `Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`,
        );
      }

      const title =
        normalizeResultTitle(form.get("title")) ?? resultTitleFromFileName(file.name);
      const examDate = normalizeExamDate(form.get("examDate"));
      if (!examDate.ok) throw invalid("Enter a valid exam date.");

      const fileName = sanitizeResultFileName(file.name);
      const buffer = Buffer.from(await file.arrayBuffer());
      if (buffer.byteLength === 0) throw invalid("The selected file is empty.");
      if (buffer.byteLength > RESULT_UPLOAD_MAX_BYTES) {
        throw new AuthError(
          "payload-too-large",
          413,
          `Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`,
        );
      }

      const pool = getPool();
      const [result] = await pool.query<ResultSetHeader>(
        "INSERT INTO result_uploads (student_id, title, exam_date, file_name, mime_type, file_size, file_data) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [id, title, examDate.value, fileName, mimeType, buffer.byteLength, buffer],
      );

      const row = await readResult(result.insertId);
      return NextResponse.json({ result: mapResultRow(row) }, { status: 201 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);
