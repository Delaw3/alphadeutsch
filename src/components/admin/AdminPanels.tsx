"use client";

import { AlertCircle, Info, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

/** Full-screen brand splash used while secure storage / the server is checked. */
export function AdminSplash({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="mobile-app-shell flex min-h-dvh flex-col items-center justify-center gap-3 bg-app-bg">
      <img
        src="/brand/logo-256.png"
        alt="Alpha Deutsch"
        width={44}
        height={44}
        className="h-11 w-11 rounded-2xl"
      />
      <p className="text-[10px] font-black uppercase tracking-[0.22em] text-app-muted">Admin</p>
      <p className="flex items-center gap-2 text-xs text-app-muted">
        <Loader2 size={13} className="animate-spin" aria-hidden />
        {label}
      </p>
    </div>
  );
}

/**
 * Centered card used by the login and error screens.
 *
 * Deliberately quiet: logo, wordmark, one micro-label, then the card. No pill, no
 * duplicate heading and no marketing copy — the form is the only focus.
 */
export function AdminPanel({ children }: { children: ReactNode }) {
  return (
    <div className="mobile-app-shell flex min-h-dvh items-center justify-center bg-app-bg px-5 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-7 flex flex-col items-center gap-1.5 text-center">
          <img
            src="/brand/logo-256.png"
            alt="Alpha Deutsch"
            width={44}
            height={44}
            className="h-11 w-11 rounded-2xl"
          />
          <h1 className="text-[19px] font-black tracking-tight text-app-text">Alpha Deutsch</h1>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-app-muted">Admin</p>
        </div>
        <div className="admin-card rounded-[26px] p-5">
          {children}
        </div>
      </div>
    </div>
  );
}

/** One-line error: icon + message, no shouting banner. */
export function AdminAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      aria-live="assertive"
      className="flex items-start gap-2 rounded-xl border border-admin-danger/30 bg-admin-danger-soft px-3 py-2 text-[12px] font-semibold leading-5 text-admin-danger"
    >
      <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Quiet informational line (e.g. the background auto-lock notice). */
export function AdminNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className="flex items-start gap-2 rounded-xl border border-admin-warning/30 bg-admin-warning-soft px-3 py-2 text-[12px] font-semibold leading-5 text-admin-warning"
    >
      <Info size={14} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
