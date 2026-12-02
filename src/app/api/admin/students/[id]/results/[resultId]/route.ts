import "server-only";

import type { RowDataPacket } from "mysql2/promise";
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
  sanitizeResultFileName,
} from "@/lib/admin/result-upload";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { AuthError } from "@/lib/auth/auth-errors";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * PATCH /api/admin/students/[id]/results/[resultId]
 *
 * Edits the title/exam date and optionally replaces the file. The result id is
 * always scoped by the student id, so an administrator cannot edit another
 * student's document by changing a URL.
 */

type ResultContext = { params: Promise<{ id: string; resultId: string }> };
type ResultRow = RowDataPacket & StoredResultRow;

function parseId(raw: string | undefined): number | null {
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function notFound(): AuthError {
  return new AuthError("not-found", 404, "Result not found.");
}

function invalid(message: string): AuthError {
  return new AuthError("invalid-input", 400, message);
}

async function readExisting(
  studentId: number,
  resultId: number,
): Promise<StoredResultRow> {
  const pool = getPool();
  const [[row]] = await pool.query<ResultRow[]>(
    `SELECT ${RESULT_SELECT_FIELDS} FROM result_uploads WHERE id = ? AND student_id = ? LIMIT 1`,
    [resultId, studentId],
  );
  if (!row) throw notFound();
  return row;
}

async function readUpdated(studentId: number, resultId: number): Promise<StoredResultRow> {
  return readExisting(studentId, resultId);
}

export const PATCH = withApiTiming<ResultContext>(
  "PATCH /api/admin/students/[id]/results/[resultId]",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const params = await context?.params;
      const studentId = parseId(params?.id);
      const resultId = parseId(params?.resultId);
      if (!studentId || !resultId) throw notFound();

      const existing = await readExisting(studentId, resultId);
      const existingDoc = mapResultRow(existing);

      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        throw invalid("The update could not be read. Try again.");
      }

      const title = normalizeResultTitle(form.get("title")) ?? existingDoc.title;
      const rawExamDate = form.get("examDate");
      let examDate = existingDoc.examDate;
      if (rawExamDate !== null) {
        const parsed = normalizeExamDate(rawExamDate);
        if (!parsed.ok) throw invalid("Enter a valid exam date.");
        examDate = parsed.value;
      }

      const file = form.get("file");
      const replacing = file instanceof File && file.size > 0;
      const pool = getPool();

      if (replacing) {
        const mimeType = (file.type || "").split(";")[0]!.trim().toLowerCase();
        if (!isAllowedResultMime(mimeType)) {
          throw new AuthError(
            "unsupported-media-type",
            415,
            "Upload a PDF, JPG, PNG or WebP result file.",
          );
        }
        if (file.size > RESULT_UPLOAD_MAX_BYTES) {
          throw new AuthError(
            "payload-too-large",
            413,
            `Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`,
          );
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        if (buffer.byteLength === 0) throw invalid("The selected file is empty.");
        if (buffer.byteLength > RESULT_UPLOAD_MAX_BYTES) {
          throw new AuthError(
            "payload-too-large",
            413,
            `Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`,
          );
        }

        await pool.query(
          "UPDATE result_uploads SET title = ?, exam_date = ?, file_name = ?, mime_type = ?, file_size = ?, file_data = ? WHERE id = ? AND student_id = ?",
          [
            title,
            examDate,
            sanitizeResultFileName(file.name),
            mimeType,
            buffer.byteLength,
            buffer,
            resultId,
            studentId,
          ],
        );
      } else {
        await pool.query(
          "UPDATE result_uploads SET title = ?, exam_date = ? WHERE id = ? AND student_id = ?",
          [title, examDate, resultId, studentId],
        );
      }

      const updated = await readUpdated(studentId, resultId);
      return NextResponse.json({ result: mapResultRow(updated) }, { status: 200 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);
