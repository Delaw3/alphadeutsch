"use client";

import {
  Check,
  Download,
  FileText,
  Loader2,
  Pencil,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AdminAlert, AdminNotice } from "@/components/admin/AdminPanels";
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
  adminApiBlob,
  adminUpdateStudentResult,
  type AdminResultDocument,
  type AdminStudent,
} from "@/lib/admin/admin-api";
import { formatDateOnly, formatLongDate } from "@/lib/admin/admin-format";
import {
  RESULT_UPLOAD_ACCEPT,
  RESULT_UPLOAD_MAX_BYTES,
  RESULT_UPLOAD_MAX_LABEL,
  formatFileSize,
  isAllowedResultMime,
} from "@/lib/admin/result-upload";

/**
 * Focused result view: preview at the top, metadata below, and edit mode that
 * can change the title/date or replace the file. The file is fetched with the
 * admin bearer token and shown from an object URL, then revoked on close.
 */

export function StudentResultView({
  student,
  result,
  onBack,
  onClose,
  onResultUpdated,
}: {
  student: AdminStudent;
  result: AdminResultDocument;
  onBack: () => void;
  onClose: () => void;
  onResultUpdated: (result: AdminResultDocument) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(result.title);
  const [draftDate, setDraftDate] = useState(result.examDate ?? "");
  const [replacement, setReplacement] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const isPdf = result.mimeType === "application/pdf";
  const isImage = result.mimeType.startsWith("image/");

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError("");
    setPreviewUrl(null);

    adminApiBlob(`/api/admin/students/${student.id}/results/${result.id}/file`)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreviewError(err instanceof AdminApiError ? err.message : "Could not open the result file.");
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [student.id, result.id, result.updatedAt, reloadToken]);

  function startEdit() {
    setDraftTitle(result.title);
    setDraftDate(result.examDate ?? "");
    setReplacement(null);
    if (fileRef.current) fileRef.current.value = "";
    setSaveError("");
    setNotice("");
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setReplacement(null);
    setSaveError("");
    if (fileRef.current) fileRef.current.value = "";
  }

  function chooseReplacement(next: File | null) {
    setSaveError("");
    if (!next) {
      setReplacement(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (!isAllowedResultMime(next.type)) {
      setSaveError("Upload a PDF, JPG, PNG or WebP result file.");
      setReplacement(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (next.size > RESULT_UPLOAD_MAX_BYTES) {
      setSaveError(`Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`);
      setReplacement(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setReplacement(next);
  }

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("title", draftTitle.trim());
      form.append("examDate", draftDate);
      if (replacement) form.append("file", replacement);
      const response = await adminUpdateStudentResult(student.id, result.id, form);
      onResultUpdated(response.result);
      setEditing(false);
      setReplacement(null);
      setNotice("Result details updated.");
      setReloadToken((value) => value + 1);
    } catch (err: unknown) {
      setSaveError(err instanceof AdminApiError ? err.message : "Could not update the result.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AdminSheetHeader
        title={editing ? "Edit result" : "Result"}
        subtitle={result.title}
        onBack={onBack}
        onClose={onClose}
        actions={
          editing ? (
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              aria-label="Save result details"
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
              aria-label="Edit result"
              title="Edit"
              className={SHEET_ICON_BUTTON}
            >
              <Pencil size={15} aria-hidden />
            </button>
          )
        }
      />

      <div className="mt-4">
        {notice ? <AdminNotice>{notice}</AdminNotice> : null}
        {saveError ? <AdminAlert>{saveError}</AdminAlert> : null}

        <div className="overflow-hidden rounded-2xl border border-app-border bg-app-surface-2">
          {previewLoading ? (
            <div className="grid h-44 place-items-center text-app-muted">
              <Loader2 size={20} className="animate-spin" aria-hidden />
              <span className="sr-only">Opening result…</span>
            </div>
          ) : previewError ? (
            <div className="p-4">
              <AdminAlert>{previewError}</AdminAlert>
              <button
                type="button"
                onClick={() => setReloadToken((value) => value + 1)}
                className={`${SHEET_SECONDARY_BUTTON} mt-2 w-full`}
              >
                Try again
              </button>
            </div>
          ) : previewUrl ? (
            isPdf ? (
              <iframe
                src={previewUrl}
                title={result.title}
                className="h-[42dvh] min-h-[240px] w-full bg-white"
              />
            ) : isImage ? (
              <img
                src={previewUrl}
                alt={result.title}
                className="max-h-[42dvh] min-h-[160px] w-full object-contain"
              />
            ) : (
              <div className="grid h-44 place-items-center text-app-muted">
                <FileText size={28} aria-hidden />
              </div>
            )
          ) : null}
        </div>

        {previewUrl ? (
          <a
            href={previewUrl}
            target="_blank"
            rel="noreferrer"
            download={result.fileName}
            className={`${SHEET_SECONDARY_BUTTON} mt-2 w-full`}
          >
            <Download size={15} aria-hidden />
            Open / download file
          </a>
        ) : null}

        {!editing ? (
          <section className="admin-card mt-4 rounded-2xl p-4">
            <h3 className="text-[11px] font-black uppercase tracking-[0.14em] text-app-muted">
              Details
            </h3>
            <dl className="mt-2 grid gap-2 text-[12px]">
              <div className="flex items-start justify-between gap-3 border-b border-app-border pb-2">
                <dt className="text-app-muted">Title</dt>
                <dd className="max-w-[65%] break-words text-right font-bold text-app-text">
                  {result.title}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-app-border pb-2">
                <dt className="text-app-muted">Exam date</dt>
                <dd className="text-right font-bold text-app-text">
                  {formatDateOnly(result.examDate)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 border-b border-app-border pb-2">
                <dt className="text-app-muted">File</dt>
                <dd className="max-w-[65%] break-all text-right font-bold text-app-text">
                  {result.fileName}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-app-muted">Size</dt>
                <dd className="text-right font-bold text-app-text">
                  {formatFileSize(result.fileSize)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-app-muted">Uploaded</dt>
                <dd className="text-right font-bold text-app-text">
                  {formatLongDate(result.createdAt)}
                </dd>
              </div>
            </dl>
          </section>
        ) : (
          <form onSubmit={(event) => void save(event)} noValidate className="mt-4 grid gap-3">
            <div className="grid gap-1.5">
              <label htmlFor="result-edit-title" className={SHEET_FIELD_LABEL}>
                Title
              </label>
              <input
                id="result-edit-title"
                type="text"
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                disabled={saving}
                className={SHEET_INPUT}
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="result-edit-date" className={SHEET_FIELD_LABEL}>
                Exam date <span className="normal-case tracking-normal">(optional)</span>
              </label>
              <input
                id="result-edit-date"
                type="date"
                value={draftDate}
                onChange={(event) => setDraftDate(event.target.value)}
                disabled={saving}
                className={SHEET_INPUT}
              />
            </div>
            <div className="grid gap-1.5">
              <span className={SHEET_FIELD_LABEL}>
                Replace file <span className="normal-case tracking-normal">(optional)</span>
              </span>
              <input
                ref={fileRef}
                id="result-replacement"
                type="file"
                accept={RESULT_UPLOAD_ACCEPT}
                onChange={(event) => chooseReplacement(event.target.files?.[0] ?? null)}
                disabled={saving}
                className="sr-only"
              />
              {replacement ? (
                <div className="flex items-center gap-2 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-bold text-app-text">
                      {replacement.name}
                    </span>
                    <span className="block text-[10px] text-app-muted">
                      {formatFileSize(replacement.size)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => chooseReplacement(null)}
                    disabled={saving}
                    aria-label="Remove replacement file"
                    className="focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-full text-app-muted hover:text-app-text"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="result-replacement"
                  className="focus-ring flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-app-border bg-app-surface px-3 text-[12px] font-bold text-app-muted transition hover:bg-app-surface-2 hover:text-app-text"
                >
                  <Upload size={15} aria-hidden />
                  Choose a replacement file
                </label>
              )}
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
    </>
  );
}
