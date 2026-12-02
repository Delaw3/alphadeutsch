"use client";

import {
  BarChart3,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Clock,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { useAdminAuth } from "@/components/admin/AdminProvider";
import { useAdminRefreshAction } from "@/components/admin/AdminShell";
import { count, initials, naira, sessionLeft, shortDate } from "@/lib/admin/admin-format";
import { adminTimeOutLabel } from "@/lib/admin/admin-timeout";
import {
  AdminApiError,
  AdminReauthRequiredError,
  adminDashboard,
  type AdminDashboardResponse,
} from "@/lib/admin/admin-api";

/**
 * Administrator dashboard.
 *
 * All figures come from the protected, read-only `/api/admin/dashboard` endpoint;
 * nothing is hardcoded and the screen makes no access decisions of its own. No
 * trend/percentage is shown unless the backend actually provides one (it does not
 * provide trends, so none are rendered).
 */

/** German-flag cap-and-books mark used in the welcome card. */
function WelcomeArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden focusable="false">
      {/* Three books read as the flag bands: black (top), red (middle), gold (bottom). */}
      <rect
        x="20"
        y="44"
        width="56"
        height="11"
        rx="5.5"
        fill="#0b0b0b"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="1"
      />
      <rect x="15" y="56" width="66" height="11" rx="5.5" fill="#dd0000" />
      <rect x="10" y="68" width="76" height="11" rx="5.5" fill="#ffce00" />
      {/* Cap keeps the brand navy + gold tassel. */}
      <path d="M48 12 86 27 48 42 10 27z" fill="#0a1224" stroke="#ffce45" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M27 33v11c0 6 9.5 9.5 21 9.5S69 50 69 44V33" fill="none" stroke="#ffce45" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M86 27v15" stroke="#ffce45" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="86" cy="45" r="3.4" fill="#ffce45" />
    </svg>
  );
}

/** Micro-label shared by every figure, so the eye reads the number first. */
const FIGURE_LABEL = "truncate text-[10px] font-black uppercase tracking-[0.14em] text-app-muted";

/** Headline figure: label, number, then at most one line of context. */
function Figure({
  label,
  value,
  note,
  className = "",
}: {
  label: string;
  value: string;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className={FIGURE_LABEL}>{label}</p>
      <p className="mt-1.5 text-[28px] font-black leading-none tabular-nums text-app-text">{value}</p>
      {note ? <p className="mt-2 text-[11px] leading-4 text-app-muted">{note}</p> : null}
    </div>
  );
}

/** Footer figure: same label treatment at a third of the width. */
function MiniFigure({
  label,
  value,
  note,
  className = "",
}: {
  label: string;
  value: string;
  note?: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className={FIGURE_LABEL}>{label}</p>
      <p className="mt-1 truncate text-[15px] font-black leading-none tabular-nums text-app-text">
        {value}
        {note ? <span className="ml-1.5 text-[10px] font-bold text-app-muted">{note}</span> : null}
      </p>
    </div>
  );
}

/** Describes the two payment states; the "due" side only turns amber when it exists. */
function PaymentSplit({ paid, due }: { paid: number; due: number }) {
  if (due === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-admin-success">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-admin-success" />
        All {count(paid)} paid
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="inline-flex items-center gap-1">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-admin-success" />
        {count(paid)} paid
      </span>
      <span aria-hidden className="text-app-border">
        ·
      </span>
      <span className="inline-flex items-center gap-1 text-admin-warning">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-admin-warning" />
        {count(due)} due
      </span>
    </span>
  );
}

function Bar({ percent }: { percent: number }) {
  const width = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div
      className="h-2.5 w-full overflow-hidden rounded-full bg-app-surface-2"
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${width}% of billed course value collected`}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-app-accent/70 to-app-accent transition-[width] duration-500"
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

/**
 * Bottom sheet that reveals the all-time platform figures.
 *
 * The backdrop fades while the panel rises with a slight scale; closing reverses
 * the same transition before the sheet unmounts. Escape, the backdrop and the X
 * all close it. The caller restores focus to the button that opened it.
 */
function PlatformTotalsSheet({
  counts,
  studentsNote,
  coursesNote,
  onClose,
}: {
  counts: AdminDashboardResponse["counts"] | undefined;
  studentsNote: string;
  coursesNote?: string;
  onClose: () => void;
}) {
  const [visible, setVisible] = useState(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const closingRef = useRef(false);
  const unmountTimer = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setVisible(false);
    unmountTimer.current = window.setTimeout(onClose, 320);
  }, [onClose]);

  useEffect(() => {
    // One frame lets the browser paint the hidden state, so the rise animates.
    const frame = window.requestAnimationFrame(() => setVisible(true));
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (unmountTimer.current !== null) window.clearTimeout(unmountTimer.current);
    };
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <button
        type="button"
        aria-label="Close platform totals"
        tabIndex={-1}
        onClick={requestClose}
        className={`absolute inset-0 h-full w-full bg-black/55 backdrop-blur-sm transition-opacity duration-300 motion-reduce:transition-none ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="platform-totals-title"
        className={`relative w-full max-w-md rounded-t-[28px] border-t border-app-border bg-app-surface px-5 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-20px_60px_rgba(0,0,0,0.32)] transition-[translate,scale,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none ${
          visible ? "translate-y-0 scale-100 opacity-100" : "translate-y-8 scale-[0.98] opacity-0"
        }`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-app-border" aria-hidden />

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
              <BarChart3 size={18} aria-hidden />
            </span>
            <div className="min-w-0">
              <h2
                id="platform-totals-title"
                className="truncate text-[16px] font-black leading-tight text-app-text"
              >
                Platform totals
              </h2>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-app-muted">
                All time
              </p>
            </div>
          </div>

          <button
            ref={closeRef}
            type="button"
            onClick={requestClose}
            aria-label="Close platform totals"
            title="Close"
            className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-full border border-app-border text-app-muted transition-colors hover:bg-app-surface-2 hover:text-app-text"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 divide-x divide-app-border">
          <Figure
            className="pr-4"
            label="Students"
            value={counts ? count(counts.students) : "—"}
            note={studentsNote}
          />
          <Figure
            className="pl-4"
            label="Registrations"
            value={counts ? count(counts.registrations) : "—"}
            note={counts ? <PaymentSplit paid={counts.paid} due={counts.pending} /> : "Paid vs due"}
          />
        </div>

        <div className="mt-4 grid grid-cols-3 divide-x divide-app-border border-t border-app-border pt-3.5">
          <MiniFigure
            className="pr-3"
            label="Courses"
            value={counts ? count(counts.courses) : "—"}
            note={coursesNote}
          />
          <MiniFigure
            className="px-3"
            label="Results"
            value={counts ? count(counts.results) : "—"}
          />
          <MiniFigure
            className="pl-3"
            label="Admins"
            value={counts ? count(counts.admins) : "—"}
          />
        </div>
      </div>
    </div>
  );
}

const QUICK_ACTIONS = [
  { href: "/courses", label: "Manage Courses", Icon: BookOpen },
  { href: "/students", label: "Registrations", Icon: ClipboardList },
  { href: "/results", label: "Reports", Icon: BarChart3 },
] as const;

export default function AdminDashboardPage() {
  const { admin, expiresAt, signOut } = useAdminAuth();
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [totalsOpen, setTotalsOpen] = useState(false);
  const totalsButtonRef = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setData(await adminDashboard());
    } catch (err: unknown) {
      if (err instanceof AdminReauthRequiredError) {
        await signOut();
        return;
      }
      setError(err instanceof AdminApiError ? err.message : "Could not load the dashboard.");
    } finally {
      setBusy(false);
    }
  }, [signOut]);

  useEffect(() => {
    void load();
  }, [load]);

  // The header refresh button belongs to this screen (it owns the data).
  useAdminRefreshAction(load, busy);

  // Keeps "session left" honest without re-fetching anything.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const counts = data?.counts;
  const billed = (data?.money.paid ?? 0) + (data?.money.pending ?? 0);
  const collectedPct = billed > 0 ? ((data?.money.paid ?? 0) / billed) * 100 : 0;
  const roleLabel = admin?.role === "super-admin" ? "Super admin" : "Admin";
  // Notes only say what the headline number cannot — never a repeat of it.
  const studentsNote = counts
    ? counts.studentsTotal > counts.students
      ? `${count(counts.studentsTotal)} records total`
      : "All records active"
    : "Active records";
  const coursesNote = counts
    ? counts.courses === 0
      ? "none yet"
      : counts.openCourses >= counts.courses
        ? "all open"
        : `${count(counts.openCourses)} open`
    : undefined;
  // Greeting stays a single line at every width; the full name lives on More.
  const firstName = admin?.name?.trim().split(/\s+/)[0] ?? "";
  const updatedAt = data?.generatedAt
    ? new Date(data.generatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : null;

  // Stable identity: the sheet's Escape handler depends on this callback.
  const closeTotals = useCallback(() => {
    setTotalsOpen(false);
    totalsButtonRef.current?.focus();
  }, []);

  return (
    <div className="grid gap-4">
      <section className="admin-card admin-hero relative overflow-hidden rounded-3xl p-5">
        {/* Brand mark as texture: present, but never competing with the text. */}
        <WelcomeArt className="pointer-events-none absolute -right-5 -top-6 h-28 w-28 opacity-[0.13]" />

        <div className="relative z-10">
          {/* One meta row instead of two pills: who you are, then how long you stay signed in. */}
          <div className="flex items-center gap-2 text-[10px] font-bold text-app-muted">
            <span className="font-black uppercase tracking-[0.16em] text-app-accent">{roleLabel}</span>
            <span aria-hidden className="h-3 w-px bg-app-border" />
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock size={11} aria-hidden />
              {sessionLeft(expiresAt, now)} left
            </span>
          </div>

          <h1 className="mt-2 truncate text-[22px] font-black leading-tight text-app-text">
            Welcome back{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1 truncate text-[12px] text-app-muted">{admin?.email}</p>
        </div>
      </section>

      {/* The full totals live in a sheet; the dashboard keeps one quiet entry. */}
      <button
        ref={totalsButtonRef}
        type="button"
        onClick={() => setTotalsOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={totalsOpen}
        className="admin-card focus-ring flex w-full items-center gap-3 rounded-3xl p-4 text-left transition duration-200 active:scale-[0.99]"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
          <BarChart3 size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black text-app-text">Platform totals</span>
          <span className="block truncate text-[11px] text-app-muted">
            {counts
              ? `${count(counts.students)} students · ${count(counts.registrations)} registrations`
              : "Students, registrations, courses & results"}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="shrink-0 text-app-muted" />
      </button>

      {error ? (
        <section className="rounded-3xl border border-admin-danger/40 bg-admin-danger-soft p-4">
          <p className="text-[12px] font-semibold leading-5 text-admin-danger">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="focus-ring mt-2 h-9 w-full rounded-xl border border-admin-danger/40 text-[12px] font-black text-admin-danger"
          >
            Try again
          </button>
        </section>
      ) : null}

      <section className="admin-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[15px] font-black text-app-text">
            <Wallet size={18} className="text-app-accent" aria-hidden />
            Course Fees
          </h2>
          <span className="text-[10px] font-black uppercase tracking-[0.16em] text-app-muted">
            {Math.round(collectedPct)}% collected
          </span>
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-3">
          <span className="text-[12px] font-bold text-app-muted">Collected</span>
          <span className="text-[18px] font-black tabular-nums text-app-text">
            {data ? naira(data.money.paid) : "—"}
          </span>
        </div>
        <div className="mt-2">
          <Bar percent={collectedPct} />
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-app-border pt-3">
          <span className="text-[12px] font-bold text-app-muted">Outstanding</span>
          <span className="text-[16px] font-black tabular-nums text-app-accent">
            {data ? naira(data.money.pending) : "—"}
          </span>
        </div>
      </section>

      <section className="admin-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-black text-app-text">Quick Actions</h2>
          <Link
            href="/more"
            className="focus-ring inline-flex items-center gap-1 rounded-full px-1 text-[12px] font-bold text-app-accent"
          >
            See All
            <ChevronRight size={14} aria-hidden />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-1">
          {QUICK_ACTIONS.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className="focus-ring flex flex-col items-center gap-2 rounded-2xl px-1 py-2 text-center transition-colors hover:bg-app-surface-2"
            >
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
                <Icon size={22} aria-hidden />
              </span>
              <span className="text-[11px] font-bold leading-4 text-app-text">{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <Link
        href="/users"
        className="admin-card focus-ring flex items-center gap-3 rounded-3xl p-4 transition-opacity active:opacity-80"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
          <Users size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black text-app-text">App users</span>
          <span className="block truncate text-[11px] text-app-muted">
            {counts
              ? `${count(counts.appUsers)} accounts · ${count(counts.appUserStudents)} students · ${count(counts.appUserPending)} pending`
              : "Mobile sign-ups"}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="shrink-0 text-app-muted" />
      </Link>

      <section className="admin-card rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-black text-app-text">Recent registrations</h2>
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-app-muted">
            Latest 5
          </span>
        </div>

        {!data ? (
          <ul className="mt-3 grid gap-2" aria-hidden>
            {[0, 1, 2, 3].map((row) => (
              <li key={row} className="h-12 animate-pulse rounded-xl bg-app-surface-2" />
            ))}
          </ul>
        ) : data.recent.length === 0 ? (
          <p className="mt-3 text-[12px] text-app-muted">No registrations yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-app-border">
            {data.recent.map((row) => (
              <li key={row.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span
                  aria-hidden
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-app-surface-2 text-[11px] font-black text-app-accent"
                >
                  {initials(row.student)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-bold text-app-text">{row.student}</p>
                  <p className="truncate text-[11px] text-app-muted">
                    {row.course} · {shortDate(row.at)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[11px] font-black tabular-nums text-app-text">
                    {row.amount === null ? "—" : naira(row.amount)}
                  </p>
                  <span
                    className={`mt-0.5 inline-flex rounded-full px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${
                      row.status === "paid"
                        ? "bg-admin-success-soft text-admin-success"
                        : "bg-admin-warning-soft text-admin-warning"
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="px-1 pb-1 text-center text-[10px] leading-4 text-app-muted">
        {updatedAt ? `Updated ${updatedAt} · ` : ""}
        Sign-in is required again after {adminTimeOutLabel()} in the background.
      </p>

      {totalsOpen ? (
        <PlatformTotalsSheet
          counts={counts}
          studentsNote={studentsNote}
          coursesNote={coursesNote}
          onClose={closeTotals}
        />
      ) : null}
    </div>
  );
}
