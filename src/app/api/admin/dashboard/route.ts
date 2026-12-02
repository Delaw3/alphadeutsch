import "server-only";

import { NextResponse } from "next/server";

import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET /api/admin/dashboard
 *
 * Read-only overview for the admin app. Every number is aggregated from the
 * existing tables — nothing is written, nothing is invented, and no parameter
 * comes from the request (the SQL is fixed, so there is no injection surface).
 *
 * Authorization happens first: `requireAdmin` resolves the administrator from
 * the bearer token AND re-checks adminlevel/status in the database, so an
 * ineligible account cannot read any of this even with a live token.
 */

const COUNTS_SQL =
  "SELECT " +
  "(SELECT COUNT(*) FROM stud2022) AS students_total, " +
  "(SELECT COUNT(*) FROM stud2022 WHERE LOWER(TRIM(status)) = 'active') AS students_active, " +
  "(SELECT COUNT(*) FROM courses) AS courses_total, " +
  "(SELECT COUNT(*) FROM courses WHERE is_open = 1) AS courses_open, " +
  "(SELECT COUNT(*) FROM course_reg) AS registrations, " +
  "(SELECT COUNT(*) FROM course_reg WHERE payment_status = 'Yes') AS registrations_paid, " +
  "(SELECT COUNT(*) FROM course_reg WHERE payment_status <> 'Yes' OR payment_status IS NULL) AS registrations_pending, " +
  "(SELECT COUNT(*) FROM results) AS results_published, " +
  "(SELECT COUNT(*) FROM stud2022 WHERE adminlevel = 'Yes' AND LOWER(TRIM(status)) = 'active') AS admins, " +
  "(SELECT COUNT(*) FROM users) AS app_users, " +
  "(SELECT COUNT(*) FROM users WHERE stud2022_id IS NOT NULL) AS app_users_students, " +
  "(SELECT COUNT(*) FROM users WHERE stud2022_id IS NULL AND LOWER(TRIM(role)) = 'student') AS app_users_pending";

const MONEY_SQL =
  "SELECT " +
  "COALESCE(SUM(CASE WHEN payment_status = 'Yes' THEN course_amount END), 0) AS paid, " +
  "COALESCE(SUM(CASE WHEN payment_status <> 'Yes' OR payment_status IS NULL THEN course_amount END), 0) AS pending " +
  "FROM course_reg";

/**
 * `stud2022` is latin1 while `course_reg` is utf8mb4, so the reg-no join needs an
 * explicit conversion on BOTH sides — a bare COLLATE raises
 * ER_COLLATION_CHARSET_MISMATCH (verified against the live schema).
 */
const RECENT_SQL =
  "SELECT cr.id, cr.`date` AS at, cr.payment_status, cr.course_amount, " +
  "c.title AS course_title, s.fullname AS student_name " +
  "FROM course_reg cr " +
  "LEFT JOIN courses c ON c.id = cr.course_id " +
  "LEFT JOIN stud2022 s ON " +
  "CONVERT(TRIM(s.reg_no) USING utf8mb4) COLLATE utf8mb4_general_ci = TRIM(cr.student_reg_no) COLLATE utf8mb4_general_ci " +
  "ORDER BY cr.`date` DESC, cr.id DESC LIMIT 5";

type CountsRow = Record<string, number | string | null>;
type MoneyRow = { paid?: string | number | null; pending?: string | number | null };
type RecentRow = {
  id: number;
  at: Date | string;
  payment_status: string | null;
  course_amount: string | number | null;
  course_title: string | null;
  student_name: string | null;
};

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isoDate = (value: Date | string): string | null => {
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export const GET = withApiTiming("GET /api/admin/dashboard", async (request: Request) => {
  try {
    const { admin } = await requireAdmin(request);
    const pool = getPool();

    const [[countRows], [moneyRows], [recentRows]] = await Promise.all([
      pool.query(COUNTS_SQL),
      pool.query(MONEY_SQL),
      pool.query(RECENT_SQL),
    ]);

    const countsRow = (countRows as CountsRow[])[0] ?? {};
    const moneyRow = (moneyRows as MoneyRow[])[0] ?? {};

    const counts = {
      students: num(countsRow.students_active),
      studentsTotal: num(countsRow.students_total),
      courses: num(countsRow.courses_total),
      openCourses: num(countsRow.courses_open),
      registrations: num(countsRow.registrations),
      paid: num(countsRow.registrations_paid),
      pending: num(countsRow.registrations_pending),
      results: num(countsRow.results_published),
      admins: num(countsRow.admins),
      appUsers: num(countsRow.app_users),
      appUserStudents: num(countsRow.app_users_students),
      appUserPending: num(countsRow.app_users_pending),
    };

    const recent = (recentRows as RecentRow[]).map((row) => ({
      id: row.id,
      student: (row.student_name ?? "").trim() || "Unknown student",
      course: (row.course_title ?? "").trim() || "—",
      status: row.payment_status === "Yes" ? ("paid" as const) : ("pending" as const),
      amount: row.course_amount === null ? null : num(row.course_amount),
      at: isoDate(row.at),
    }));

    return NextResponse.json(
      {
        admin,
        generatedAt: Date.now(),
        counts,
        money: { paid: num(moneyRow.paid), pending: num(moneyRow.pending), currency: "NGN" },
        recent,
      },
      { status: 200 },
    );
  } catch (error) {
    return adminErrorResponse(error);
  }
});
