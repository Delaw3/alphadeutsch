"use client";

import {
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminAlert, AdminNotice } from "@/components/admin/AdminPanels";
import {
  AdminSheetHeader,
  SHEET_FIELD_LABEL,
  SHEET_INPUT,
  SHEET_PRIMARY_BUTTON,
  SHEET_SECONDARY_BUTTON,
} from "@/components/admin/AdminSheetHeader";
import {
  AdminApiError,
  adminStudentResults,
  adminUploadStudentResult,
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
  resultTitleFromFileName,
} from "@/lib/admin/result-upload";

/**
 * Results view: upload a scan/PDF at the top and list every uploaded document
 * below. Clicking a row opens the focused result view where it can be previewed
 * and edited.
 */

function ResultIcon({ mimeType }: { mimeType: string }) {
  const isPdf = mimeType === "application/pdf";
  return (
    <span
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${
        isPdf ? "bg-admin-danger-soft text-admin-danger" : "bg-admin-gold-soft text-app-accent"
      }`}
    >
      {isPdf ? <FileText size={18} aria-hidden /> : <ImageIcon size={18} aria-hidden />}
    </span>
  );
}

export function StudentResultsView({
  student,
  onBack,
  onClose,
  onOpenResult,
}: {
  student: AdminStudent;
  onBack: () => void;
  onClose: () => void;
  onOpenResult: (result: AdminResultDocument) => void;
}) {
  const [results, setResults] = useState<AdminResultDocument[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [examDate, setExamDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await adminStudentResults(student.id);
      setResults(response.results);
    } catch (err: unknown) {
      setError(err instanceof AdminApiError ? err.message : "Could not load results.");
    } finally {
      setLoading(false);
    }
  }, [student.id]);

  useEffect(() => {
    void load();
  }, [load]);

  function chooseFile(next: File | null) {
    setUploadError("");
    if (!next) {
      setFile(null);
      return;
    }
    if (!isAllowedResultMime(next.type)) {
      setUploadError("Upload a PDF, JPG, PNG or WebP result file.");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (next.size > RESULT_UPLOAD_MAX_BYTES) {
      setUploadError(`Result files must be ${RESULT_UPLOAD_MAX_LABEL} or smaller.`);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setFile(next);
    if (!title.trim()) setTitle(resultTitleFromFileName(next.name));
  }

  function clearFile() {
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (uploading || !file) return;
    setUploading(true);
    setUploadError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("examDate", examDate);
      form.append("file", file);
      const response = await adminUploadStudentResult(student.id, form);
      setResults((current) => [response.result, ...(current ?? [])]);
      setTitle("");
      setExamDate("");
      clearFile();
      setNotice("Result uploaded. It is ready to open below.");
    } catch (err: unknown) {
      setUploadError(err instanceof AdminApiError ? err.message : "Could not upload the result.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <AdminSheetHeader title="Results" subtitle={student.name} onBack={onBack} onClose={onClose} />

      <div className="mt-4">
        {notice ? <AdminNotice>{notice}</AdminNotice> : null}

        <section className="admin-card rounded-2xl p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-admin-gold-soft text-app-accent">
              <Upload size={16} aria-hidden />
            </span>
            <div>
              <h3 className="text-[13px] font-black text-app-text">Upload result</h3>
              <p className="text-[10px] leading-4 text-app-muted">
                PDF, JPG, PNG or WebP · up to {RESULT_UPLOAD_MAX_LABEL}
              </p>
            </div>
          </div>

          <form onSubmit={(event) => void upload(event)} noValidate className="mt-3 grid gap-3">
            <div className="grid gap-1.5">
              <label htmlFor="result-title" className={SHEET_FIELD_LABEL}>
                Title
              </label>
              <input
                id="result-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. B1 result slip"
                disabled={uploading}
                className={SHEET_INPUT}
              />
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="result-exam-date" className={SHEET_FIELD_LABEL}>
                Exam date <span className="normal-case tracking-normal">(optional)</span>
              </label>
              <input
                id="result-exam-date"
                type="date"
                value={examDate}
                onChange={(event) => setExamDate(event.target.value)}
                disabled={uploading}
                className={SHEET_INPUT}
              />
            </div>

            <div className="grid gap-1.5">
              <span className={SHEET_FIELD_LABEL}>Result file</span>
              <input
                ref={fileRef}
                id="result-file"
                type="file"
                accept={RESULT_UPLOAD_ACCEPT}
                onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
                disabled={uploading}
                className="sr-only"
              />
              {file ? (
                <div className="flex items-center gap-2 rounded-xl border border-app-border bg-app-surface-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-bold text-app-text">
                      {file.name}
                    </span>
                    <span className="block text-[10px] text-app-muted">
                      {formatFileSize(file.size)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={clearFile}
                    disabled={uploading}
                    aria-label="Remove selected file"
                    className="focus-ring grid h-7 w-7 shrink-0 place-items-center rounded-full text-app-muted hover:text-app-text"
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="result-file"
                  className="focus-ring flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-app-border bg-app-surface px-3 text-[12px] font-bold text-app-muted transition hover:bg-app-surface-2 hover:text-app-text"
                >
                  <Upload size={15} aria-hidden />
                  Choose result file
                </label>
              )}
            </div>

            {uploadError ? <AdminAlert>{uploadError}</AdminAlert> : null}

            <button type="submit" disabled={uploading || !file} className={SHEET_PRIMARY_BUTTON}>
              {uploading ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                  Uploading…
                </>
              ) : (
                <>
                  <Upload size={16} aria-hidden />
                  Upload result
                </>
              )}
            </button>
          </form>
        </section>

        <div className="mt-5 flex items-baseline justify-between gap-3">
          <h3 className="text-[13px] font-black text-app-text">Uploaded results</h3>
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-app-muted">
            {results ? `${results.length} file${results.length === 1 ? "" : "s"}` : "—"}
          </span>
        </div>

        {loading ? (
          <div className="mt-3 grid gap-2" aria-hidden>
            {[0, 1].map((row) => (
              <div key={row} className="h-16 animate-pulse rounded-2xl bg-app-surface-2" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-3 grid gap-2">
            <AdminAlert>{error}</AdminAlert>
            <button type="button" onClick={() => void load()} className={SHEET_SECONDARY_BUTTON}>
              Try again
            </button>
          </div>
        ) : !results || results.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-app-border px-5 py-7 text-center">
            <FileText size={22} className="mx-auto text-app-muted" aria-hidden />
            <p className="mt-2 text-[12px] font-bold text-app-text">No results uploaded yet</p>
            <p className="mt-1 text-[11px] leading-5 text-app-muted">
              Upload a scan or PDF above and it will appear here.
            </p>
          </div>
        ) : (
          <ul className="mt-3 grid gap-2">
            {results.map((result) => (
              <li key={result.id}>
                <button
                  type="button"
                  onClick={() => onOpenResult(result)}
                  className="admin-card focus-ring flex w-full items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.99]"
                >
                  <ResultIcon mimeType={result.mimeType} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-black text-app-text">
                      {result.title}
                    </span>
                    <span className="block truncate text-[11px] text-app-muted">
                      {formatDateOnly(result.examDate)} · {formatFileSize(result.fileSize)}
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] text-app-muted">
                      Uploaded {formatLongDate(result.createdAt)}
                    </span>
                  </span>
                  <ChevronRight size={16} aria-hidden className="shrink-0 text-app-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
