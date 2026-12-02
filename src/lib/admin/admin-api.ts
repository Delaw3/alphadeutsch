/**
 * API client for the admin app.
 *
 * Every request authenticates with `Authorization: Bearer` — the admin app never
 * uses cookies, so it cannot pick up (or leak) a student session.
 *
 * While the background auto-lock rule requires reauthentication, this client refuses to
 * send anything except the sign-in/sign-out calls (`allowAnonymous`), so a stale
 * screen cannot keep talking to protected endpoints behind the login screen.
 */

import { apiErrorCode } from "@/lib/apiFetch";
import type { AdminResultDocument } from "./result-document";

import { clearAdminSession, getAdminToken } from "./admin-session-store";

export type { AdminResultDocument } from "./result-document";

export type AdminRole = "admin" | "super-admin";

export type AdminIdentity = {
  id: number;
  name: string;
  email: string;
  role: AdminRole;
};

export type AdminSessionResponse = {
  admin: AdminIdentity;
  expiresAt: number;
};

export type AdminSigninResponse = {
  sessionToken: string;
  expiresAt: number;
  admin: AdminIdentity;
};

export type AdminRecentRegistration = {
  id: number;
  student: string;
  course: string;
  status: "paid" | "pending";
  amount: number | null;
  at: string | null;
};

export type AdminDashboardResponse = {
  admin: AdminIdentity;
  generatedAt: number;
  counts: {
    students: number;
    studentsTotal: number;
    courses: number;
    openCourses: number;
    registrations: number;
    paid: number;
    pending: number;
    results: number;
    admins: number;
    appUsers: number;
    appUserStudents: number;
    appUserPending: number;
  };
  money: { paid: number; pending: number; currency: string };
  recent: AdminRecentRegistration[];
};

export class AdminApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

/** Thrown locally (no network) when the app must sign in again first. */
export class AdminReauthRequiredError extends AdminApiError {
  constructor(message = "Sign in again to continue.") {
    super(message, 401, "reauth-required");
    this.name = "AdminReauthRequiredError";
  }
}

let reauthPending = false;

export function setAdminReauthPending(value: boolean): void {
  reauthPending = value;
}

export function isAdminReauthPending(): boolean {
  return reauthPending;
}

export type AdminApiOptions = RequestInit & {
  /** Sign-in / sign-out only: skips the reauthentication gate and 401 handling. */
  allowAnonymous?: boolean;
};

function apiBase(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(/\/+$/, "");
}

async function readPayload(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export { apiErrorCode };

/**
 * Performs an admin API call.
 *
 * - `allowAnonymous: false` (default): blocked while reauthentication is pending,
 *   sends the bearer token, and a 401 clears local state and asks for a login.
 * - `allowAnonymous: true`: used by sign-in and by sign-out-with-explicit-token.
 */
export async function adminApiFetch<T>(path: string, options: AdminApiOptions = {}): Promise<T> {
  const { allowAnonymous = false, headers: callerHeaders, body, ...rest } = options;

  if (!allowAnonymous && reauthPending) throw new AdminReauthRequiredError();

  const headers = new Headers(callerHeaders);
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (!headers.has("Content-Type") && !isFormData) {
    headers.set("Content-Type", "application/json");
  }

  const token = getAdminToken();
  if (!allowAnonymous) {
    if (!token) throw new AdminReauthRequiredError("Sign in to continue.");
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      ...rest,
      headers,
      body: typeof body === "string" ? body : body ?? undefined,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new AdminApiError("The request timed out. Please try again.", 0);
    }
    // Network/CORS failures land here. Log the resolved target in development so
    // a misconfigured NEXT_PUBLIC_API_BASE_URL is obvious instead of looking like
    // a dead connection.
    if (process.env.NODE_ENV !== "production") {
      console.error("[admin-api] cannot reach", `${apiBase()}${path}`, error);
    }
    throw new AdminApiError(
      "Cannot reach the admin API. Check that the server is running and reachable.",
      0,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const payload = await readPayload(response);

  if (!response.ok) {
    const message =
      (payload as { error?: string } | null)?.error ?? "An error occurred. Please try again.";
    const code = (payload as { code?: string } | null)?.code;

    if (response.status === 401 && !allowAnonymous) {
      await clearAdminSession();
      reauthPending = true;
      throw new AdminReauthRequiredError(message || "Sign in again to continue.");
    }
    throw new AdminApiError(message, response.status, code);
  }

  return payload as T;
}

/** Administrator sign-in. Never persists anything by itself. */
export async function adminSignIn(email: string, password: string): Promise<AdminSigninResponse> {
  return adminApiFetch<AdminSigninResponse>("/api/admin/auth/signin", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    allowAnonymous: true,
  });
}

/** Validates the current token server-side (and re-checks admin eligibility). */
export async function adminSession(): Promise<AdminSessionResponse> {
  return adminApiFetch<AdminSessionResponse>("/api/admin/auth/session", { method: "GET" });
}

export async function adminDashboard(): Promise<AdminDashboardResponse> {
  return adminApiFetch<AdminDashboardResponse>("/api/admin/dashboard", { method: "GET" });
}

export type AdminStudent = {
  id: number;
  name: string;
  regNo: string;
  email: string;
  phone: string | null;
  status: string;
};

export type AdminStudentsResponse = {
  students: AdminStudent[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  query: string;
};

export type AdminStudentDetail = AdminStudent & {
  placeOfBirth: string;
  /** YYYY-MM-DD when the stored value can be normalised. */
  dob: string;
  joinedAt: string | null;
};

export type AdminStudentUpdateInput = {
  name: string;
  email: string;
  phone: string;
  placeOfBirth: string;
  dob: string;
  status: string;
};

/** Student directory page (server-side search + paging, read-only). */
export async function adminStudents(
  params: { q?: string; limit?: number; offset?: number } = {},
): Promise<AdminStudentsResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (typeof params.limit === "number") search.set("limit", String(params.limit));
  if (typeof params.offset === "number") search.set("offset", String(params.offset));
  const suffix = search.toString();
  return adminApiFetch<AdminStudentsResponse>(`/api/admin/students${suffix ? `?${suffix}` : ""}`, {
    method: "GET",
  });
}

/** One student's editable profile. */
export async function adminStudent(
  studentId: number,
): Promise<{ student: AdminStudentDetail }> {
  return adminApiFetch<{ student: AdminStudentDetail }>(`/api/admin/students/${studentId}`, {
    method: "GET",
  });
}

/** Correct the student's name, contact details, birth details or status. */
export async function adminUpdateStudent(
  studentId: number,
  input: AdminStudentUpdateInput,
): Promise<{ student: AdminStudentDetail }> {
  return adminApiFetch<{ student: AdminStudentDetail }>(`/api/admin/students/${studentId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

/** Uploaded result documents (metadata only; bytes are fetched separately). */
export async function adminStudentResults(
  studentId: number,
): Promise<{ results: AdminResultDocument[] }> {
  return adminApiFetch<{ results: AdminResultDocument[] }>(
    `/api/admin/students/${studentId}/results`,
    { method: "GET" },
  );
}

/** Multipart upload of one result document. */
export async function adminUploadStudentResult(
  studentId: number,
  form: FormData,
): Promise<{ result: AdminResultDocument }> {
  return adminApiFetch<{ result: AdminResultDocument }>(
    `/api/admin/students/${studentId}/results`,
    { method: "POST", body: form },
  );
}

/** Edit a result's title/date, or replace its file. */
export async function adminUpdateStudentResult(
  studentId: number,
  resultId: number,
  form: FormData,
): Promise<{ result: AdminResultDocument }> {
  return adminApiFetch<{ result: AdminResultDocument }>(
    `/api/admin/students/${studentId}/results/${resultId}`,
    { method: "PATCH", body: form },
  );
}

export type AdminUserStatus = "student" | "pending" | "not-student";

export type AdminAppUser = {
  id: number;
  name: string | null;
  email: string;
  role: string;
  status: AdminUserStatus;
  studentId: number | null;
  regNo: string | null;
  verified: boolean;
  joinedAt: string | null;
};

export type AdminUsersResponse = {
  users: AdminAppUser[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  query: string;
  filter: string;
  summary: { total: number; students: number; pending: number; notStudents: number };
};

/** Mobile-app accounts (read-only) with student-link status. */
export async function adminUsers(
  params: { q?: string; filter?: string; limit?: number; offset?: number } = {},
): Promise<AdminUsersResponse> {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.filter && params.filter !== "all") search.set("filter", params.filter);
  if (typeof params.limit === "number") search.set("limit", String(params.limit));
  if (typeof params.offset === "number") search.set("offset", String(params.offset));
  const suffix = search.toString();
  return adminApiFetch<AdminUsersResponse>(`/api/admin/users${suffix ? `?${suffix}` : ""}`, {
    method: "GET",
  });
}

/** Raw bytes (student photos) with the same auth + 401 semantics as the JSON client. */
export async function adminApiBlob(path: string): Promise<Blob> {
  if (reauthPending) throw new AdminReauthRequiredError();
  const token = getAdminToken();
  if (!token) throw new AdminReauthRequiredError("Sign in to continue.");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  let response: Response;
  try {
    response = await fetch(`${apiBase()}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new AdminApiError("The request timed out. Please try again.", 0);
    }
    throw new AdminApiError("Cannot reach the admin API. Check that the server is running.", 0);
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 401) {
    await clearAdminSession();
    reauthPending = true;
    throw new AdminReauthRequiredError();
  }
  if (!response.ok) {
    throw new AdminApiError(
      response.status === 404 ? "No photo on file." : "Photo is unavailable.",
      response.status,
    );
  }
  return response.blob();
}

/**
 * Revokes an explicit token. Best effort: returns false instead of throwing, so
 * logout and the background auto-lock rule still clear local state when offline.
 */
export async function adminRevokeToken(token: string | null): Promise<boolean> {
  if (!token) return false;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5_000);
    const response = await fetch(`${apiBase()}/api/admin/auth/signout`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Logout: revokes the server session, then clears the Keystore entry, the
 * background timestamp and the in-memory identity. Local state is cleared even
 * if the server call failed, so the device never keeps a usable token visible.
 */
export async function adminSignOut(): Promise<void> {
  await adminRevokeToken(getAdminToken());
  await clearAdminSession();
  reauthPending = false;
}

/**
 * The background auto-lock rule fired: revoke the previous token (best effort) and clear
 * every trace of the local session before the login screen renders.
 */
export async function adminForceReauth(): Promise<void> {
  await adminRevokeToken(getAdminToken());
  await clearAdminSession();
  reauthPending = true;
}
