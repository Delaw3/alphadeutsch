import { isRealCalendarDate } from "./date-only";
import { normalizeDob, normalizeEmail } from "../auth/auth-errors";

/**
 * Student-profile editing rules (pure, shared by the admin PATCH route and its
 * unit tests).
 *
 * Only the fields an administrator is allowed to correct are accepted. The
 * registration number and every credential column (`killer`, `reset_token`,
 * `adminlevel`, `super`) are intentionally absent: changing them here could
 * break app links or escalate privileges.
 */

export type NormalizedStudentProfile = {
  name: string;
  email: string;
  phone: string;
  placeOfBirth: string;
  dob: string;
  /** Stored in the legacy casing: "Active" or "Inactive". */
  status: string;
};

export type StudentProfileResult =
  | { ok: true; value: NormalizedStudentProfile }
  | { ok: false; error: string };

const PHONE_RE = /^[0-9+()\-\s]{5,30}$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeStudentProfile(raw: unknown): StudentProfileResult {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Enter the student's details." };
  }
  const input = raw as Record<string, unknown>;

  const name = text(input.name).replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: "Full name must be between 2 and 100 characters." };
  }

  const email = normalizeEmail(input.email);
  if (!email || email.length > 100) {
    return { ok: false, error: "Enter a valid email address (up to 100 characters)." };
  }

  const phone = text(input.phone).replace(/\s+/g, " ");
  if (!PHONE_RE.test(phone)) {
    return { ok: false, error: "Enter a valid phone number (5-30 digits/symbols)." };
  }

  const placeOfBirth = text(input.placeOfBirth);
  if (placeOfBirth.length > 100) {
    return { ok: false, error: "Place of birth must be 100 characters or fewer." };
  }

  const dob = normalizeDob(input.dob);
  if (!dob || !isRealCalendarDate(dob)) {
    return { ok: false, error: "Enter a valid date of birth." };
  }

  const statusRaw = text(input.status);
  if (statusRaw.length < 1 || statusRaw.length > 20) {
    return { ok: false, error: "Status must be between 1 and 20 characters." };
  }
  const statusLower = statusRaw.toLowerCase();
  const status: string =
    statusLower === "active" ? "Active" : statusLower === "inactive" ? "Inactive" : statusRaw;

  return { ok: true, value: { name, email, phone, placeOfBirth, dob, status } };
}
