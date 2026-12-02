/**
 * Shared shape for administrator-uploaded result documents (scans/PDFs).
 *
 * This module is pure and safe for both the server routes and the browser
 * bundle. The bytes themselves are never part of this shape; the client fetches
 * the protected file endpoint separately and turns it into an object URL.
 */

export type AdminResultDocument = {
  id: number;
  studentId: number;
  title: string;
  /** YYYY-MM-DD, or null when no exam date was supplied. */
  examDate: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export type StoredResultRow = {
  id: number;
  student_id: number;
  title: string;
  exam_date: Date | string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: Date | string | null;
  updated_at: Date | string | null;
};

/** Metadata only — deliberately excludes `file_data`. */
export const RESULT_SELECT_FIELDS =
  "id, student_id, title, exam_date, file_name, mime_type, file_size, created_at, updated_at";

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** MySQL DATE without timezone drift (the value is a calendar date). */
function dateOnly(value: Date | string | null): string | null {
  if (!value) return null;
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  }
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function mapResultRow(row: StoredResultRow): AdminResultDocument {
  return {
    id: row.id,
    studentId: row.student_id,
    title: (row.title ?? "").trim() || "Result",
    examDate: dateOnly(row.exam_date),
    fileName: (row.file_name ?? "").trim() || "result",
    mimeType: (row.mime_type ?? "").trim() || "application/octet-stream",
    fileSize: Number(row.file_size ?? 0),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}
