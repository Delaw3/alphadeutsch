/**
 * Student-directory query parsing + LIKE escaping (pure, unit-tested).
 *
 * The directory is read-only and server-paginated. Everything that reaches SQL is
 * either a bound parameter or a number clamped here, and user wildcards are
 * escaped so a search for "100%" cannot turn into a pattern match.
 */

export const STUDENT_PAGE_SIZE = 30;
export const STUDENT_MAX_PAGE_SIZE = 50;
export const STUDENT_QUERY_MAX_LENGTH = 64;

export type StudentQuery = {
  /** Normalised search term ("" when empty). */
  q: string;
  /** `%term%` with wildcards escaped, or null when there is no term. */
  like: string | null;
  limit: number;
  offset: number;
};

function toInt(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

/** Escapes LIKE metacharacters so a literal search stays literal. */
export function likePattern(term: string): string {
  const escaped = term.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return `%${escaped}%`;
}

/**
 * Normalises `?q=&limit=&offset=` into a bounded, SQL-ready shape.
 * Unknown/blank/malformed input falls back to defaults instead of throwing.
 */
export function parseStudentQuery(input: {
  q?: unknown;
  limit?: unknown;
  offset?: unknown;
}): StudentQuery {
  const rawQuery = typeof input.q === "string" ? input.q.trim().slice(0, STUDENT_QUERY_MAX_LENGTH) : "";

  const requestedLimit = toInt(input.limit);
  const limit =
    requestedLimit === null || requestedLimit < 1
      ? STUDENT_PAGE_SIZE
      : Math.min(requestedLimit, STUDENT_MAX_PAGE_SIZE);

  const requestedOffset = toInt(input.offset);
  const offset = requestedOffset === null ? 0 : requestedOffset;

  return {
    q: rawQuery,
    like: rawQuery.length > 0 ? likePattern(rawQuery.toLowerCase()) : null,
    limit,
    offset,
  };
}
