/**
 * Mobile-app user directory query parsing (pure, unit-tested).
 *
 * The admin "App users" screen lists the `users` table (mobile sign-ups) and
 * distinguishes three states, derived from data — never from client input:
 *   student      linked to a `stud2022` row (users.stud2022_id IS NOT NULL)
 *   pending      role = 'student' but not linked yet
 *   not-student  no link and not marked as a student
 *
 * Only bound parameters leave this module; `filter` is an enum and paging is
 * clamped.
 */

import { likePattern } from "./student-search";

export const USER_PAGE_SIZE = 30;
export const USER_MAX_PAGE_SIZE = 50;
export const USER_QUERY_MAX_LENGTH = 64;

export type UserFilter = "all" | "students" | "pending" | "not-students";

export const USER_FILTERS: ReadonlyArray<{ value: UserFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "students", label: "Students" },
  { value: "pending", label: "Pending" },
  { value: "not-students", label: "Not students" },
];

export type UserQuery = {
  q: string;
  like: string | null;
  filter: UserFilter;
  limit: number;
  offset: number;
};

function toInt(value: unknown): number | null {
  const text =
    typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

export function parseUserFilter(value: unknown): UserFilter {
  return value === "students" || value === "pending" || value === "not-students" ? value : "all";
}

export function parseUserQuery(input: {
  q?: unknown;
  filter?: unknown;
  limit?: unknown;
  offset?: unknown;
}): UserQuery {
  const q =
    typeof input.q === "string" ? input.q.trim().slice(0, USER_QUERY_MAX_LENGTH) : "";

  const requestedLimit = toInt(input.limit);
  const limit =
    requestedLimit === null || requestedLimit < 1
      ? USER_PAGE_SIZE
      : Math.min(requestedLimit, USER_MAX_PAGE_SIZE);

  const requestedOffset = toInt(input.offset);
  const offset = requestedOffset === null ? 0 : requestedOffset;

  return {
    q,
    like: q.length > 0 ? likePattern(q.toLowerCase()) : null,
    filter: parseUserFilter(input.filter),
    limit,
    offset,
  };
}

/** SQL fragment for a filter — fixed strings, never built from user input. */
export function userFilterClause(filter: UserFilter): string {
  if (filter === "students") return "u.stud2022_id IS NOT NULL";
  if (filter === "pending") return "u.stud2022_id IS NULL AND LOWER(TRIM(u.role)) = 'student'";
  if (filter === "not-students") return "u.stud2022_id IS NULL AND LOWER(TRIM(u.role)) <> 'student'";
  return "";
}
