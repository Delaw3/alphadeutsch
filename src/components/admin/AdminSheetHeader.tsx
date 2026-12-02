"use client";

import { ChevronLeft, X } from "lucide-react";
import type { ReactNode } from "react";

/** Every admin sheet view labels the dialog with this id. */
export const SHEET_TITLE_ID = "admin-sheet-title";

export const SHEET_ICON_BUTTON =
  "focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-full border border-app-border text-app-muted transition-colors hover:bg-app-surface-2 hover:text-app-text disabled:cursor-not-allowed disabled:opacity-60";

export const SHEET_PRIMARY_BUTTON =
  "focus-ring inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-app-accent px-4 text-sm font-black text-app-on-accent transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60";

export const SHEET_SECONDARY_BUTTON =
  "focus-ring inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-app-border px-4 text-[13px] font-bold text-app-text transition hover:bg-app-surface-2 disabled:opacity-60";

export const SHEET_INPUT =
  "focus-ring min-h-[46px] w-full rounded-xl border border-app-border bg-app-surface-2 px-3 text-[13px] text-app-text placeholder:text-app-muted disabled:opacity-70";

export const SHEET_FIELD_LABEL = "text-[11px] font-black uppercase tracking-[0.12em] text-app-muted";

/**
 * Sticky header used by every student-workspace view: optional back arrow,
 * title/subtitle, optional actions (edit/save), then the close X.
 */
export function AdminSheetHeader({
  title,
  subtitle,
  onBack,
  onClose,
  actions,
  autoFocusClose = true,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onClose: () => void;
  actions?: ReactNode;
  autoFocusClose?: boolean;
}) {
  return (
    <header className="sticky top-0 z-20 -mx-5 flex items-start justify-between gap-3 border-b border-app-border bg-app-surface/95 px-5 pb-3 pt-1 backdrop-blur">
      <div className="flex min-w-0 items-start gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            title="Back"
            className="focus-ring -ml-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-app-muted transition-colors hover:bg-app-surface-2 hover:text-app-text"
          >
            <ChevronLeft size={18} aria-hidden />
          </button>
        ) : null}
        <div className="min-w-0">
          <h2
            id={SHEET_TITLE_ID}
            className="truncate text-[16px] font-black leading-tight text-app-text"
          >
            {title}
          </h2>
          {subtitle ? (
            <p className="mt-0.5 truncate text-[10px] font-bold uppercase tracking-[0.14em] text-app-muted">
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <button
          type="button"
          onClick={onClose}
          autoFocus={autoFocusClose}
          aria-label="Close"
          title="Close"
          className={SHEET_ICON_BUTTON}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </header>
  );
}
