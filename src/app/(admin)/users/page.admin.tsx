"use client";

import { Search, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminAlert } from "@/components/admin/AdminPanels";
import { useAdminRefreshAction } from "@/components/admin/AdminShell";
import { PhotoLightbox } from "@/components/admin/PhotoLightbox";
import { StudentAvatar } from "@/components/admin/StudentAvatar";
import { initials, shortDate } from "@/lib/admin/admin-format";
import { AdminApiError, adminUsers, type AdminAppUser } from "@/lib/admin/admin-api";
import { USER_FILTERS, USER_PAGE_SIZE, type UserFilter } from "@/lib/admin/user-search";

/**
 * Mobile-app accounts (read-only).
 *
 * Lists `users` — the accounts created inside the mobile app, not the legacy
 * student table — and labels each one with its real relationship to a student
 * record: Student (linked), Pending (marked student, not linked yet) or
 * Not student (no link). The chips double as filters and carry live counts.
 */

const SEARCH_DEBOUNCE_MS = 300;

type Summary = { total: number; students: number; pending: number; notStudents: number };

function StatusChip({ status }: { status: AdminAppUser["status"] }) {
  if (status === "student") {
    return (
      <span className="shrink-0 rounded-full bg-admin-success-soft px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-admin-success">
        Student
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="shrink-0 rounded-full bg-admin-warning-soft px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-admin-warning">
        Pending
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-full border border-app-border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-app-muted">
      Not student
    </span>
  );
}

export default function AdminUsersPage() {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [users, setUsers] = useState<AdminAppUser[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  // Stale-response guard: only the newest request may write state.
  const requestId = useRef(0);

  const openPhoto = useCallback((url: string, label: string) => {
    triggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setLightbox({ url, label });
  }, []);

  const closePhoto = useCallback(() => {
    setLightbox(null);
    triggerRef.current?.focus?.();
  }, []);

  const fetchPage = useCallback(
    async (searchTerm: string, activeFilter: UserFilter, offset: number, mode: "replace" | "append") => {
      const id = ++requestId.current;
      if (mode === "replace") {
        setLoading(true);
        setError("");
      } else {
        setLoadingMore(true);
      }

      try {
        const page = await adminUsers({
          q: searchTerm,
          filter: activeFilter,
          limit: USER_PAGE_SIZE,
          offset,
        });
        if (id !== requestId.current) return;
        setUsers((current) => (mode === "replace" ? page.users : [...current, ...page.users]));
        setSummary(page.summary);
        setTotal(page.total);
        setHasMore(page.hasMore);
      } catch (err: unknown) {
        if (id !== requestId.current) return;
        setError(
          err instanceof AdminApiError ? err.message : "Could not load app users. Please try again.",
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

  useEffect(() => {
    const handle = setTimeout(() => setApplied(term.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [term]);

  useEffect(() => {
    void fetchPage(applied, filter, 0, "replace");
  }, [applied, filter, fetchPage]);

  useAdminRefreshAction(() => void fetchPage(applied, filter, 0, "replace"), loading);

  const isNarrowed = applied.length > 0 || filter !== "all";
  const countLabel = loading
    ? "Loading accounts…"
    : total === null
      ? "—"
      : isNarrowed
        ? `${total.toLocaleString("en-NG")} ${total === 1 ? "match" : "matches"}`
        : `${total.toLocaleString("en-NG")} accounts`;

  const chipCount = (value: UserFilter): number | null => {
    if (!summary) return null;
    if (value === "all") return summary.total;
    if (value === "students") return summary.students;
    if (value === "pending") return summary.pending;
    return summary.notStudents;
  };

  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-[20px] font-black leading-tight text-app-text">App users</h1>
          <p className="mt-0.5 text-[11px] text-app-muted" aria-live="polite">
            {countLabel}
          </p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
          <Users size={18} aria-hidden />
        </span>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter accounts">
        {USER_FILTERS.map((option) => {
          const active = filter === option.value;
          const value = chipCount(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={`focus-ring flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                active
                  ? "border-app-accent/60 bg-admin-gold-soft text-app-accent"
                  : "border-app-border text-app-muted"
              }`}
            >
              {option.label}
              {value !== null ? (
                <span className={active ? "text-app-accent" : "text-app-muted"}>{value}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="relative">
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Search name, email or reg no"
          aria-label="Search app users"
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
        ) : users.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-[13px] font-bold text-app-text">No accounts match</p>
            <p className="mt-1 text-[11px] leading-5 text-app-muted">
              {isNarrowed
                ? "Try another search term or switch the filter."
                : "No one has created an app account yet."}
            </p>
            {isNarrowed ? (
              <button
                type="button"
                onClick={() => {
                  setTerm("");
                  setFilter("all");
                }}
                className="focus-ring mt-3 h-9 rounded-xl border border-app-border px-4 text-[12px] font-black text-app-text"
              >
                Reset
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-app-border">
            {users.map((user) => (
              <li key={user.id} className="flex items-center gap-3 px-4 py-3">
                {user.studentId ? (
                  <StudentAvatar
                    studentId={user.studentId}
                    name={user.name ?? user.email}
                    onOpenPhoto={openPhoto}
                  />
                ) : (
                  <span
                    aria-hidden
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-app-border bg-app-surface-2 text-[11px] font-black text-app-muted"
                  >
                    {initials(user.name ?? user.email)}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[13px] font-bold text-app-text">
                      {user.name ?? user.email}
                    </p>
                    <StatusChip status={user.status} />
                  </div>
                  <p className="truncate text-[11px] text-app-muted">
                    {user.name ? user.email : user.regNo ?? "No student record"}
                  </p>
                  <p className="truncate text-[10px] text-app-muted">
                    {user.regNo && user.name ? `${user.regNo} · ` : ""}
                    Joined {shortDate(user.joinedAt)}
                    {user.verified ? " · verified" : " · unverified"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {hasMore ? (
        <button
          type="button"
          onClick={() => void fetchPage(applied, filter, users.length, "append")}
          disabled={loadingMore}
          className="focus-ring h-11 w-full rounded-2xl border border-app-border text-[12px] font-black text-app-text disabled:opacity-60"
        >
          {loadingMore ? "Loading…" : "Load more"}
        </button>
      ) : null}

      {users.length > 0 ? (
        <p className="pb-1 text-center text-[10px] leading-4 text-app-muted">
          Showing {users.length.toLocaleString("en-NG")} of {total?.toLocaleString("en-NG") ?? "—"}
        </p>
      ) : null}

      {lightbox ? (
        <PhotoLightbox src={lightbox.url} label={lightbox.label} onClose={closePhoto} />
      ) : null}
    </div>
  );
}
