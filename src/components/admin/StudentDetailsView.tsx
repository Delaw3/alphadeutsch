"use client";

import {
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Clock,
  Copy,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Maximize2,
  Pencil,
  Phone,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { StudentAvatar } from "@/components/admin/StudentAvatar";
import { PhotoLightbox } from "@/components/admin/PhotoLightbox";
import { AdminAlert } from "@/components/admin/AdminPanels";
import {
  AdminSheetHeader,
  SHEET_FIELD_LABEL,
  SHEET_ICON_BUTTON,
  SHEET_INPUT,
  SHEET_PRIMARY_BUTTON,
  SHEET_SECONDARY_BUTTON,
} from "@/components/admin/AdminSheetHeader";
import {
  AdminApiError,
  adminStudent,
  adminUpdateStudent,
  type AdminStudent,
  type AdminStudentDetail,
  type AdminStudentUpdateInput,
} from "@/lib/admin/admin-api";
import { formatDateOnly, formatLongDate } from "@/lib/admin/admin-format";

/**
 * Student details view inside the animated admin sheet.
 *
 * The list row already has a name/reg/email, so those appear instantly while the
 * full record (DOB, place of birth, joined date) loads. Edit reveals only the
 * whitelisted fields accepted by the PATCH route; the registration number stays
 * read-only.
 */

const STATUS_LABEL: Record<string, string> = { active: "Active", inactive: "Inactive" };

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable or denied */
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-full border border-app-border text-app-muted transition-colors hover:bg-app-surface-2 hover:text-app-text"
    >
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
    </button>
  );
}

function DetailField({
  icon,
  label,
  value,
  className = "",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-app-muted">
        <span className="text-app-accent">{icon}</span>
        {label}
      </p>
      <p className="mt-1 break-words text-[13px] font-bold leading-5 text-app-text">{value || "—"}</p>
    </div>
  );
}

export function StudentDetailsView({
  student,
  onClose,
  onViewResults,
  onStudentUpdated,
}: {
  student: AdminStudent;
  onClose: () => void;
  onViewResults: () => void;
  onStudentUpdated: (student: AdminStudentDetail) => void;
}) {
  const [detail, setDetail] = useState<AdminStudentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<AdminStudentUpdateInput>({
    name: "",
    email: "",
    phone: "",
    placeOfBirth: "",
    dob: "",
    status: "active",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; label: string } | null>(null);
  const photoTrigger = useRef<HTMLElement | null>(null);

  const shown: AdminStudentDetail = detail ?? {
    ...student,
    placeOfBirth: "",
    dob: "",
    joinedAt: null,
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await adminStudent(student.id);
      setDetail(response.student);
    } catch (err: unknown) {
      setError(err instanceof AdminApiError ? err.message : "Could not load this student.");
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 3200);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const openPhoto = useCallback((url: string, label: string) => {
    photoTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setLightbox({ url, label });
  }, []);

  const closePhoto = useCallback(() => {
    setLightbox(null);
    photoTrigger.current?.focus?.();
  }, []);

  function startEdit() {
    setDraft({
      name: shown.name,
      email: shown.email,
      phone: shown.phone ?? "",
      placeOfBirth: shown.placeOfBirth,
      dob: shown.dob,
      status: shown.status,
    });
    setSaveError("");
    setSaved(false);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setSaveError("");
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError("");
    setSaved(false);
    try {
      const response = await adminUpdateStudent(student.id, draft);
      setDetail(response.student);
      setEditing(false);
      setSaved(true);
      onStudentUpdated(response.student);
    } catch (err: unknown) {
      setSaveError(err instanceof AdminApiError ? err.message : "Could not save the changes.");
    } finally {
      setSaving(false);
    }
  }

  const statusOptions = Array.from(
    new Set(["active", "inactive", shown.status].filter((value) => value.length > 0)),
  );

  return (
    <>
      <AdminSheetHeader
        title={editing ? "Edit student" : "Student details"}
        subtitle={editing ? "Update record" : undefined}
        onClose={onClose}
        actions={
          editing ? (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              aria-label="Save student details"
              title="Save"
              className={SHEET_ICON_BUTTON}
            >
              {saving ? (
                <Loader2 size={16} className="animate-spin" aria-hidden />
              ) : (
                <Check size={16} aria-hidden />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={startEdit}
              disabled={loading || !detail}
              aria-label="Edit student details"
              title="Edit"
              className={SHEET_ICON_BUTTON}
            >
              <Pencil size={15} aria-hidden />
            </button>
          )
        }
      />

      <div className="mt-4">
        {error ? (
          <div className="grid gap-2">
            <AdminAlert>{error}</AdminAlert>
            <button type="button" onClick={() => void load()} className={SHEET_SECONDARY_BUTTON}>
              Try again
            </button>
          </div>
        ) : null}
        {saved ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex items-center gap-2 rounded-xl border border-admin-success/25 bg-admin-success-soft px-3 py-2 text-[11px] font-bold text-admin-success"
          >
            <CircleCheck size={14} aria-hidden />
            Student details updated
          </div>
        ) : null}
        {saveError ? <AdminAlert>{saveError}</AdminAlert> : null}

        <div className="mt-4 flex items-start gap-3">
          <span className="relative shrink-0">
            <StudentAvatar
              studentId={student.id}
              name={shown.name}
              sizeClass="h-16 w-16"
              className="text-[18px]"
              onOpenPhoto={openPhoto}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border border-app-surface bg-app-surface-2 text-app-muted shadow-sm"
            >
              <Maximize2 size={10} />
            </span>
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="break-words text-[18px] font-black leading-snug text-app-text">
              {editing ? draft.name || shown.name : shown.name}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-app-border bg-app-surface-2 px-2 py-0.5 text-[10px] font-bold text-app-muted">
                {shown.regNo || "No reg. no"}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${
                  (editing ? draft.status : shown.status) === "active"
                    ? "bg-admin-success-soft text-admin-success"
                    : "bg-admin-warning-soft text-admin-warning"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                {statusLabel((editing ? draft.status : shown.status) || "unknown")}
              </span>
            </div>
          </div>
        </div>

        {!editing ? (
          <>
            <section className="mt-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[11px] font-black uppercase tracking-[0.14em] text-app-muted">
                  Contact
                </h3>
                <span className="text-[10px] text-app-muted">Tap to open</span>
              </div>
              <div className="mt-2 grid gap-2">
                <div className="admin-card flex items-center gap-3 rounded-2xl p-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-app-surface-2 text-app-accent">
                    <Mail size={15} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-[0.12em] text-app-muted">
                      Email
                    </p>
                    {shown.email ? (
                      <a
                        href={`mailto:${shown.email}`}
                        className="block break-all text-[13px] font-bold text-app-text underline-offset-2 hover:underline"
                      >
                        {shown.email}
                      </a>
                    ) : (
                      <p className="text-[13px] font-bold text-app-text">—</p>
                    )}
                  </div>
                  {shown.email ? <CopyButton value={shown.email} label="email" /> : null}
                </div>

                <div className="admin-card flex items-center gap-3 rounded-2xl p-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-app-surface-2 text-app-accent">
                    <Phone size={15} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-[0.12em] text-app-muted">
                      Phone
                    </p>
                    {shown.phone ? (
                      <a
                        href={`tel:${shown.phone.replace(/\s+/g, "")}`}
                        className="block text-[13px] font-bold text-app-text underline-offset-2 hover:underline"
                      >
                        {shown.phone}
                      </a>
                    ) : (
                      <p className="text-[13px] font-bold text-app-text">—</p>
                    )}
                  </div>
                  {shown.phone ? <CopyButton value={shown.phone} label="phone" /> : null}
                </div>
              </div>
            </section>

            <section className="admin-card mt-3 rounded-2xl p-4">
              <h3 className="text-[11px] font-black uppercase tracking-[0.14em] text-app-muted">
                Personal
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4">
                <DetailField
                  icon={<CalendarDays size={12} aria-hidden />}
                  label="Date of birth"
                  value={loading && !detail ? "Loading…" : formatDateOnly(shown.dob)}
                />
                <DetailField
                  icon={<Clock size={12} aria-hidden />}
                  label="Joined"
                  value={loading && !detail ? "Loading…" : formatLongDate(shown.joinedAt)}
                />
                <DetailField
                  className="col-span-2"
                  icon={<MapPin size={12} aria-hidden />}
                  label="Place of birth"
                  value={loading && !detail ? "Loading…" : shown.placeOfBirth}
                />
              </div>
            </section>

            <button
              type="button"
              onClick={onViewResults}
              className="focus-ring mt-4 flex min-h-[58px] w-full items-center gap-3 rounded-2xl bg-app-accent px-3.5 text-left text-app-on-accent transition active:scale-[0.99]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-black/10">
                <FileText size={17} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black">View result</span>
                <span className="block text-[11px] font-semibold leading-4 opacity-75">
                  Upload or review result documents
                </span>
              </span>
              <ChevronRight size={17} aria-hidden className="shrink-0" />
            </button>
          </>
        ) : (
          <form onSubmit={(event) => void save(event)} noValidate className="mt-4 grid gap-3">
            <div className="admin-card grid gap-3 rounded-2xl p-4">
            <div className="grid gap-1.5">
              <label htmlFor="student-name" className={SHEET_FIELD_LABEL}>
                Full name
              </label>
              <input
                id="student-name"
                type="text"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                disabled={saving}
                className={SHEET_INPUT}
                autoComplete="name"
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="student-email" className={SHEET_FIELD_LABEL}>
                Email address
              </label>
              <input
                id="student-email"
                type="email"
                inputMode="email"
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                disabled={saving}
                className={SHEET_INPUT}
                autoComplete="email"
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="student-phone" className={SHEET_FIELD_LABEL}>
                Phone number
              </label>
              <input
                id="student-phone"
                type="tel"
                value={draft.phone}
                onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
                disabled={saving}
                className={SHEET_INPUT}
                autoComplete="tel"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <label htmlFor="student-dob" className={SHEET_FIELD_LABEL}>
                  Date of birth
                </label>
                <input
                  id="student-dob"
                  type="date"
                  value={draft.dob}
                  onChange={(event) => setDraft({ ...draft, dob: event.target.value })}
                  disabled={saving}
                  className={SHEET_INPUT}
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="student-status" className={SHEET_FIELD_LABEL}>
                  Status
                </label>
                <select
                  id="student-status"
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value })}
                  disabled={saving}
                  className={SHEET_INPUT}
                >
                  {statusOptions.map((option) => (
                    <option key={option} value={option}>
                      {statusLabel(option)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="student-place" className={SHEET_FIELD_LABEL}>
                Place of birth
              </label>
              <input
                id="student-place"
                type="text"
                value={draft.placeOfBirth}
                onChange={(event) => setDraft({ ...draft, placeOfBirth: event.target.value })}
                disabled={saving}
                className={SHEET_INPUT}
              />
            </div>
            </div>

            <div className="mt-1 flex gap-2">
              <button type="submit" disabled={saving} className={`${SHEET_PRIMARY_BUTTON} flex-1`}>
                {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
                Save changes
              </button>
              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className={`${SHEET_SECONDARY_BUTTON} flex-1`}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {lightbox ? (
        <PhotoLightbox src={lightbox.url} label={lightbox.label} onClose={closePhoto} />
      ) : null}
    </>
  );
}
