import "server-only";

import { NextResponse } from "next/server";

import { parseStudentQuery } from "@/lib/admin/student-search";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET /api/admin/students?q=&limit=&offset=
 *
 * Read-only student directory for the admin app.
 *
 * - Admin-authorized (token + `adminlevel`/`status` re-checked in SQL).
 * - Search covers name, registration number and e-mail, case-insensitively.
 *   User input is bound as a parameter and its LIKE wildcards are escaped, so a
 *   search can never alter the statement.
 * - Fixed field list: `killer`/`reset_token` are never selected.
 * - Paged (`limit` clamped, `offset` bounded) with a total for the current filter.
 */

const SELECT_FIELDS = "id, fullname, reg_no, email, phone_no, status";
const SEARCH_WHERE =
  " WHERE (LOWER(TRIM(fullname)) LIKE ? OR LOWER(TRIM(reg_no)) LIKE ? OR LOWER(TRIM(email)) LIKE ?)";

type StudentRow = {
  id: number;
  fullname: string | null;
  reg_no: string | null;
  email: string | null;
  phone_no: string | null;
  status: string | null;
};

export const GET = withApiTiming("GET /api/admin/students", async (request: Request) => {
  try {
    await requireAdmin(request);

    const url = new URL(request.url);
    const { q, like, limit, offset } = parseStudentQuery({
      q: url.searchParams.get("q"),
      limit: url.searchParams.get("limit"),
      offset: url.searchParams.get("offset"),
    });

    const where = like ? SEARCH_WHERE : "";
    const filterParams = like ? [like, like, like] : [];
    const pool = getPool();

    const [[countRows], [rows]] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total FROM stud2022${where}`, filterParams),
      pool.query(
        `SELECT ${SELECT_FIELDS} FROM stud2022${where} ORDER BY TRIM(fullname) ASC, id ASC LIMIT ? OFFSET ?`,
        [...filterParams, limit, offset],
      ),
    ]);

    const total = Number((countRows as Array<{ total?: number | string }>)[0]?.total ?? 0);

    const students = (rows as StudentRow[]).map((row) => ({
      id: row.id,
      name: (row.fullname ?? "").trim() || "Unnamed student",
      regNo: (row.reg_no ?? "").trim(),
      email: (row.email ?? "").trim(),
      phone: row.phone_no ? String(row.phone_no).trim() || null : null,
      status: ((row.status ?? "").trim().toLowerCase() || "unknown") as string,
    }));

    return NextResponse.json(
      {
        students,
        total,
        limit,
        offset,
        hasMore: offset + students.length < total,
        query: q,
      },
      { status: 200 },
    );
  } catch (error) {
    return adminErrorResponse(error);
  }
});
