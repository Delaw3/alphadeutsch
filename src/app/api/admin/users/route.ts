import "server-only";

import { NextResponse } from "next/server";

import { parseUserQuery, userFilterClause } from "@/lib/admin/user-search";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET /api/admin/users?q=&filter=all|students|pending|not-students&limit=&offset=
 *
 * Mobile-app accounts (`users`), not legacy student records.
 *
 * Each row carries a derived `status`:
 *   student      linked to a stud2022 row (users.stud2022_id IS NOT NULL)
 *   pending      role = 'student' but no link yet
 *   not-student  no link and not marked as a student
 *
 * The summary block always reflects the whole table, so the screen can show the
 * real split regardless of the active filter. Read-only; the join is on the
 * integer `stud2022.id`, so the latin1/utf8mb4 mismatch cannot bite.
 */

const SELECT_COLS =
  "u.id, u.name, u.email, u.role, u.stud2022_id, u.email_verified_at, u.created_at, s.reg_no";
const FROM = " FROM users u LEFT JOIN stud2022 s ON s.id = u.stud2022_id";
const SEARCH_CLAUSE =
  "(LOWER(TRIM(u.email)) LIKE ? OR LOWER(TRIM(COALESCE(u.name, ''))) LIKE ? OR LOWER(TRIM(s.reg_no)) LIKE ?)";

type UserRow = {
  id: number;
  name: string | null;
  email: string;
  role: string | null;
  stud2022_id: number | null;
  email_verified_at: Date | string | null;
  created_at: Date | string;
  reg_no: string | null;
};

type SummaryRow = {
  total?: number | string | null;
  students?: number | string | null;
  pending?: number | string | null;
  not_students?: number | string | null;
};

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const iso = (value: Date | string): string | null => {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export const GET = withApiTiming("GET /api/admin/users", async (request: Request) => {
  try {
    await requireAdmin(request);

    const url = new URL(request.url);
    const { q, like, filter, limit, offset } = parseUserQuery({
      q: url.searchParams.get("q"),
      filter: url.searchParams.get("filter"),
      limit: url.searchParams.get("limit"),
      offset: url.searchParams.get("offset"),
    });

    const clauses: string[] = [];
    const filterParams: unknown[] = [];
    if (like) {
      clauses.push(SEARCH_CLAUSE);
      filterParams.push(like, like, like);
    }
    const filterSql = userFilterClause(filter);
    if (filterSql) clauses.push(filterSql);
    const where = clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";

    const pool = getPool();
    const [[countRows], [rows], [summaryRows]] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total${FROM}${where}`, filterParams),
      pool.query(
        `SELECT ${SELECT_COLS}${FROM}${where} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
        [...filterParams, limit, offset],
      ),
      pool.query(
        "SELECT COUNT(*) AS total, " +
          "SUM(stud2022_id IS NOT NULL) AS students, " +
          "SUM(stud2022_id IS NULL AND LOWER(TRIM(role)) = 'student') AS pending, " +
          "SUM(stud2022_id IS NULL AND LOWER(TRIM(role)) <> 'student') AS not_students " +
          "FROM users",
      ),
    ]);

    const total = num((countRows as Array<{ total?: unknown }>)[0]?.total);
    const summaryRow = (summaryRows as SummaryRow[])[0] ?? {};

    const users = (rows as UserRow[]).map((row) => {
      const linked = row.stud2022_id !== null && row.stud2022_id !== undefined;
      const role = (row.role ?? "").trim().toLowerCase();
      const name = (row.name ?? "").trim();
      return {
        id: row.id,
        name: name.length > 0 ? name : null,
        email: (row.email ?? "").trim(),
        role: role || "user",
        status: linked ? ("student" as const) : role === "student" ? ("pending" as const) : ("not-student" as const),
        studentId: linked ? Number(row.stud2022_id) : null,
        regNo: (row.reg_no ?? "").trim() || null,
        verified: row.email_verified_at !== null,
        joinedAt: iso(row.created_at),
      };
    });

    return NextResponse.json(
      {
        users,
        total,
        limit,
        offset,
        hasMore: offset + users.length < total,
        query: q,
        filter,
        summary: {
          total: num(summaryRow.total),
          students: num(summaryRow.students),
          pending: num(summaryRow.pending),
          notStudents: num(summaryRow.not_students),
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return adminErrorResponse(error);
  }
});
