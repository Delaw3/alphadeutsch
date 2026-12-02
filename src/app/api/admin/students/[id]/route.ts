import "server-only";

import type { RowDataPacket } from "mysql2/promise";
import { NextResponse } from "next/server";

import { normalizeStudentProfile } from "@/lib/admin/student-profile";
import { adminErrorResponse, requireAdmin } from "@/lib/auth/admin-routes";
import { AuthError, normalizeDob } from "@/lib/auth/auth-errors";
import { getPool } from "@/lib/db";
import { withApiTiming } from "@/lib/monitoring/perf";

/**
 * GET   /api/admin/students/[id]  — one student's editable profile
 * PATCH /api/admin/students/[id]  — correct name, contact, birth details, status
 *
 * The registration number and all credential columns (`killer`, `reset_token`,
 * `adminlevel`, `super`) are never selected or written. Only the six fields the
 * admin UI exposes are updated, with a fixed parameterized statement.
 */

type StudentContext = { params: Promise<{ id: string }> };

type StudentRow = RowDataPacket & {
  id: number;
  fullname: string | null;
  reg_no: string | null;
  email: string | null;
  phone_no: string | null;
  place_of_birth: string | null;
  dob: string | null;
  status: string | null;
  time: Date | string | null;
};

const SELECT_FIELDS =
  "id, fullname, reg_no, email, phone_no, place_of_birth, dob, status, `time`";

function parseId(raw: string | undefined): number | null {
  if (typeof raw !== "string" || !/^\d{1,9}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function dateText(value: unknown): string {
  const normalized = normalizeDob(value);
  return normalized ?? (typeof value === "string" ? value.trim() : "");
}

function mapStudent(row: StudentRow) {
  return {
    id: row.id,
    name: (row.fullname ?? "").trim() || "Unnamed student",
    regNo: (row.reg_no ?? "").trim(),
    email: (row.email ?? "").trim(),
    phone: (row.phone_no ?? "").trim() || null,
    placeOfBirth: (row.place_of_birth ?? "").trim(),
    dob: dateText(row.dob),
    status: (row.status ?? "").trim().toLowerCase() || "unknown",
    joinedAt: iso(row.time),
  };
}

function notFound(): AuthError {
  return new AuthError("not-found", 404, "Student not found.");
}

function isDuplicate(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "ER_DUP_ENTRY"
  );
}

async function readStudent(id: number): Promise<StudentRow | null> {
  const pool = getPool();
  const [[row]] = await pool.query<StudentRow[]>(
    `SELECT ${SELECT_FIELDS} FROM stud2022 WHERE id = ? LIMIT 1`,
    [id],
  );
  return row ?? null;
}

export const GET = withApiTiming<StudentContext>(
  "GET /api/admin/students/[id]",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const id = parseId((await context?.params)?.id);
      if (!id) throw notFound();

      const row = await readStudent(id);
      if (!row) throw notFound();
      return NextResponse.json({ student: mapStudent(row) }, { status: 200 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);

export const PATCH = withApiTiming<StudentContext>(
  "PATCH /api/admin/students/[id]",
  async (request, context) => {
    try {
      await requireAdmin(request);
      const id = parseId((await context?.params)?.id);
      if (!id) throw notFound();

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        throw new AuthError("invalid-input", 400, "Enter the student's details.");
      }

      const parsed = normalizeStudentProfile(body);
      if (!parsed.ok) throw new AuthError("invalid-input", 400, parsed.error);
      const profile = parsed.value;

      const existing = await readStudent(id);
      if (!existing) throw notFound();

      const pool = getPool();
      try {
        await pool.query(
          "UPDATE stud2022 SET fullname = ?, email = ?, phone_no = ?, place_of_birth = ?, dob = ?, status = ? WHERE id = ?",
          [
            profile.name,
            profile.email,
            profile.phone,
            profile.placeOfBirth,
            profile.dob,
            profile.status,
            id,
          ],
        );
      } catch (error) {
        if (isDuplicate(error)) {
          throw new AuthError(
            "conflict",
            409,
            "Another student already uses that email address or phone number.",
          );
        }
        throw error;
      }

      const updated = await readStudent(id);
      if (!updated) throw notFound();
      return NextResponse.json({ student: mapStudent(updated) }, { status: 200 });
    } catch (error) {
      return adminErrorResponse(error);
    }
  },
);
