import { isRealCalendarDate } from "./date-only";
import { normalizeDob } from "../auth/auth-errors";

/**
 * Result-document upload rules (pure, shared by the API routes, the admin UI and
 * unit tests).
 *
 * The files are scans/PDFs of result slips, not the legacy structured `results`
 * rows. Four megabytes leaves room for the multipart envelope under Vercel's
 * ~4.5 MB function request limit.
 */

export const RESULT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const RESULT_UPLOAD_MAX_LABEL = "4 MB";
export const RESULT_UPLOAD_TITLE_MAX = 200;

export const RESULT_UPLOAD_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const RESULT_UPLOAD_ACCEPT = RESULT_UPLOAD_MIME_TYPES.join(",");

export function isAllowedResultMime(value: string | null | undefined): boolean {
  const mime = (value ?? "").split(";")[0]?.trim().toLowerCase();
  return RESULT_UPLOAD_MIME_TYPES.includes(mime as (typeof RESULT_UPLOAD_MIME_TYPES)[number]);
}

/**
 * Keeps only the final path segment and removes characters that are unsafe in a
 * stored filename or a Content-Disposition header. The original name is only
 * used for display/download; the bytes themselves are stored by row id.
 */
export function sanitizeResultFileName(raw: string): string {
  const base = (raw || "").split(/[\\/]/).pop() ?? "";
  const withoutControls = Array.from(base)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("");
  const cleaned = withoutControls.replace(/[<>:"|?*]/g, "_").trim();
  return (cleaned || "result").slice(0, 180);
}

/** "B1-result-slip_2026.pdf" -> "B1 result slip 2026" for a default title. */
export function resultTitleFromFileName(raw: string): string {
  const name = sanitizeResultFileName(raw).replace(/\.[a-z0-9]{1,8}$/i, "");
  const title = name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return (title || "Result").slice(0, RESULT_UPLOAD_TITLE_MAX);
}

export function normalizeResultTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.trim().replace(/\s+/g, " ").slice(0, RESULT_UPLOAD_TITLE_MAX);
  return title.length > 0 ? title : null;
}

/**
 * Exam date is optional. Empty means "no date"; a non-empty but invalid date is
 * rejected so a typo cannot silently disappear.
 */
export function normalizeExamDate(
  raw: unknown,
): { ok: true; value: string | null } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false };
  const value = raw.trim();
  if (!value) return { ok: true, value: null };
  const normalized = normalizeDob(value);
  return normalized && isRealCalendarDate(normalized)
    ? { ok: true, value: normalized }
    : { ok: false };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Safe extension for a download filename derived from the validated MIME type. */
export function resultFileExtension(mimeType: string): string {
  switch ((mimeType ?? "").split(";")[0]?.trim().toLowerCase()) {
    case "application/pdf":
      return "pdf";
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "bin";
  }
}
