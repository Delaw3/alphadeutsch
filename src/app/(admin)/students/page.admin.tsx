"use client";

import { ChevronRight, Search, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminAlert } from "@/components/admin/AdminPanels";
import { useAdminRefreshAction } from "@/components/admin/AdminShell";
import { PhotoLightbox } from "@/components/admin/PhotoLightbox";
import { StudentAvatar } from "@/components/admin/StudentAvatar";
import { StudentWorkspace } from "@/components/admin/StudentWorkspace";
import {
  AdminApiError,
  adminStudents,
  type AdminStudent,
  type AdminStudentDetail,
} from "@/lib/admin/admin-api";
import { STUDENT_PAGE_SIZE } from "@/lib/admin/student-search";

/**
 * Student directory (read-only).
 *
 * Lists `stud2022` through the protected `/api/admin/students` endpoint with
 * server-side search (name, registration number, e-mail) and paging. No writes,
 * no invented figures: every row and the total come from the database.
 */

const SEARCH_DEBOUNCE_MS = 300;

export default function AdminStudentsPage() {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<AdminStudent | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const studentTriggerRef = useRef<HTMLElement | null>(null);

  // Remembers what opened the viewer so focus can return there on close.
  const openPhoto = useCallback((url: string, label: string) => {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setLightbox({ url, label });
  }, []);

  const closePhoto = useCallback(() => {
    setLightbox(null);
    triggerRef.current?.focus?.();
  }, []);

  // The workspace restores focus to the row/content button that opened it.
  const openStudent = useCallback((student: AdminStudent) => {
    studentTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedStudent(student);
  }, []);

  const closeStudent = useCallback(() => {
    setSelectedStudent(null);
    studentTriggerRef.current?.focus?.();
  }, []);

  const updateStudent = useCallback((updated: AdminStudentDetail) => {
    setStudents((current) =>
      current.map((student) =>
        student.id === updated.id
          ? {
              ...student,
              name: updated.name,
              regNo: updated.regNo,
              email: updated.email,
              phone: updated.phone,
              status: updated.status,
            }
          : student,
      ),
    );
    setSelectedStudent((current) =>
      current && current.id === updated.id
        ? {
            ...current,
            name: updated.name,
            regNo: updated.regNo,
            email: updated.email,
            phone: updated.phone,
            status: updated.status,
          }
        : current,
    );
  }, []);

  // Stale-response guard: only the newest request may write state.
  const requestId = useRef(0);

  const fetchPage = useCallback(
    async (searchTerm: string, offset: number, mode: "replace" | "append") => {
      const id = ++requestId.current;
      if (mode === "replace") {
        setLoading(true);
        setError("");
      } else {
        setLoadingMore(true);
      }

      try {
        const page = await adminStudents({ q: searchTerm, limit: STUDENT_PAGE_SIZE, offset });
        if (id !== requestId.current) return;
        setStudents((current) => (mode === "replace" ? page.students : [...current, ...page.students]));
        setTotal(page.total);
        setHasMore(page.hasMore);
      } catch (err: unknown) {
        if (id !== requestId.current) return;
        setError(
          err instanceof AdminApiError ? err.message : "Could not load students. Please try again.",
        );
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [],
  );

  // Debounced search: typing resets the list to page one.
  useEffect(() => {
    const handle = setTimeout(() => setApplied(term.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [term]);

  useEffect(() => {
    void fetchPage(applied, 0, "replace");
  }, [applied, fetchPage]);

  useAdminRefreshAction(() => void fetchPage(applied, 0, "replace"), loading);

  const isSearching = applied.length > 0;
  const countLabel = loading
    ? "Loading students…"
    : total === null
      ? "—"
      : isSearching
        ? `${total.toLocaleString("en-NG")} ${total === 1 ? "match" : "matches"}`
        : `${total.toLocaleString("en-NG")} students`;

  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-[20px] font-black leading-tight text-app-text">Students</h1>
          <p className="mt-0.5 text-[11px] text-app-muted" aria-live="polite">
            {countLabel}
          </p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
          <Users size={18} aria-hidden />
        </span>
      </div>

      <div className="relative">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Search name, reg no or email"
          aria-label="Search students"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          className="focus-ring min-h-[48px] w-full rounded-2xl border border-app-border bg-app-surface pl-11 pr-11 text-sm text-app-text placeholder:text-app-muted [appearance:none] [&::-webkit-search-cancel-button]:hidden"
        />
        <Search
          size={16}
          aria-hidden
          className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-app-muted"
        />
        {term.length > 0 ? (
          <button
            type="button"
            onClick={() => setTerm("")}
            aria-label="Clear search"
            className="focus-ring absolute right-2 top-1/2 z-10 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-app-muted"
          >
            <X size={15} aria-hidden />
          </button>
        ) : null}
      </div>

      {error ? <AdminAlert>{error}</AdminAlert> : null}

      <section className="admin-card overflow-hidden rounded-3xl">
        {loading ? (
          <ul aria-hidden>
            {Array.from({ length: 6 }).map((_, index) => (
              <li
                key={index}
                className="flex items-center gap-3 border-b border-app-border px-4 py-3 last:border-b-0"
              >
                <span className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-app-surface-2" />
                <span className="grid flex-1 gap-1.5">
                  <span className="h-3 w-1/2 animate-pulse rounded bg-app-surface-2" />
                  <span className="h-2.5 w-3/4 animate-pulse rounded bg-app-surface-2" />
                </span>
              </li>
            ))}
          </ul>
        ) : students.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-[13px] font-bold text-app-text">
              {isSearching ? "No students match that search" : "No students found"}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-app-muted">
              {isSearching
                ? "Try a different name, registration number or e-mail."
                : "The student table is empty."}
            </p>
            {isSearching ? (
              <button
                type="button"
                onClick={() => setTerm("")}
                className="focus-ring mt-3 h-9 rounded-xl border border-app-border px-4 text-[12px] font-black text-app-text"
              >
                Clear search
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-app-border">
            {students.map((student) => (
              <li key={student.id} className="flex items-center gap-3 px-4 py-2.5">
                <StudentAvatar
                  studentId={student.id}
                  name={student.name}
                  onOpenPhoto={openPhoto}
                />
                <button
                  type="button"
                  onClick={() => openStudent(student)}
                  aria-haspopup="dialog"
                  className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 text-left transition active:opacity-75"
                >
                  <span className="block min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="min-w-0 truncate text-[13px] font-bold text-app-text">
                        {student.name}
                      </span>
                      {student.status !== "active" ? (
                        <span className="shrink-0 rounded-full bg-admin-warning-soft px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-admin-warning">
                          {student.status}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-app-muted">
                      <span className="font-semibold text-app-text/80">{student.regNo}</span>
                      <span aria-hidden> · </span>
                      {student.email}
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden className="shrink-0 text-app-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {hasMore ? (
        <button
          type="button"
          onClick={() => void fetchPage(applied, students.length, "append")}
          disabled={loadingMore}
          className="focus-ring h-11 w-full rounded-2xl border border-app-border text-[12px] font-black text-app-text disabled:opacity-60"
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      ) : null}

      {students.length > 0 ? (
        <p className="pb-1 text-center text-[10px] leading-4 text-app-muted">
          Showing {students.length.toLocaleString("en-NG")} of {total?.toLocaleString("en-NG") ?? "—"}
        </p>
      ) : null}

      {lightbox ? (
        <PhotoLightbox src={lightbox.url} label={lightbox.label} onClose={closePhoto} />
      ) : null}

      {selectedStudent ? (
        <StudentWorkspace
          student={selectedStudent}
          onClose={closeStudent}
          onStudentUpdated={updateStudent}
        />
      ) : null}
    </div>
  );
}
