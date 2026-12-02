"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";

import { useAdminAuth } from "@/components/admin/AdminProvider";
import { useAdminTheme } from "@/components/admin/AdminThemeProvider";
import { initials, sessionEndsAt, sessionLeft } from "@/lib/admin/admin-format";
import { adminTimeOutLabel } from "@/lib/admin/admin-timeout";
import { ADMIN_THEME_OPTIONS, type AdminThemePreference } from "@/lib/admin/admin-theme";

const THEME_ICONS: Record<
  AdminThemePreference,
  ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean }>
> = {
  system: Monitor,
  light: Sun,
  dark: Moon,
};

/**
 * More / settings.
 *
 * Hosts the theme selector (Dark · Light · System), the signed-in administrator's
 * details and the security notes. The selector applies instantly, persists for
 * the next launch, and never touches the session or the token.
 */
export default function AdminMorePage() {
  const { admin, expiresAt, signOut } = useAdminAuth();
  const { preference, resolved, setPreference } = useAdminTheme();
  const [now, setNow] = useState(() => Date.now());
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const roleLabel = admin?.role === "super-admin" ? "Super admin" : "Admin";

  return (
    <div className="grid gap-4">
      <section className="admin-card admin-hero rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-admin-gold-soft text-[15px] font-black text-app-accent">
            {initials(admin?.name ?? "Administrator")}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-black text-app-text">
              {admin?.name ?? "Administrator"}
            </p>
            <p className="truncate text-[12px] text-app-muted">{admin?.email}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="inline-flex rounded-full bg-app-accent/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-app-accent">
            {roleLabel}
          </span>
          <span className="inline-flex rounded-full border border-app-border px-2 py-1 text-[10px] font-bold text-app-muted">
            Session · {sessionLeft(expiresAt, now)} left
          </span>
        </div>
      </section>

      <section className="admin-card rounded-3xl p-5">
        <h2 className="text-sm font-black text-app-text">Appearance</h2>
        <p className="mt-1 text-[12px] leading-5 text-app-muted">
          Applies immediately to every admin screen and is remembered next time.
        </p>

        <div role="radiogroup" aria-label="Theme" className="mt-3 grid gap-2">
          {ADMIN_THEME_OPTIONS.map((option) => {
            const checked = preference === option.value;
            const Icon = THEME_ICONS[option.value];
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => setPreference(option.value)}
                className={`focus-ring flex items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-colors ${
                  checked ? "border-app-accent/60 bg-admin-gold-soft" : "border-app-border"
                }`}
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                    checked ? "bg-app-accent/20 text-app-accent" : "bg-app-surface-2 text-app-muted"
                  }`}
                >
                  <Icon size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold text-app-text">{option.label}</span>
                  <span className="block text-[11px] leading-4 text-app-muted">
                    {option.description}
                  </span>
                </span>
                {checked ? <Check size={16} className="shrink-0 text-app-accent" aria-hidden /> : null}
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] leading-4 text-app-muted" aria-live="polite">
          Currently showing the <span className="font-bold text-app-text">{resolved}</span> appearance
          {preference === "system" ? " (from your device setting)" : ""}.
        </p>
      </section>

      <section className="admin-card rounded-3xl p-5">
        <h2 className="text-sm font-black text-app-text">Security</h2>
        <dl className="mt-3 grid gap-2.5 text-[12px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Auto-lock</dt>
            <dd className="text-right font-bold text-app-text">{adminTimeOutLabel()} in background</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Session ends</dt>
            <dd className="text-right font-bold text-app-text">{sessionEndsAt(expiresAt)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Sign-in</dt>
            <dd className="text-right font-bold text-app-text">Existing admin password</dd>
          </div>
        </dl>
        <button
          type="button"
          onClick={() => {
            setSigningOut(true);
            void signOut();
          }}
          disabled={signingOut}
          className="focus-ring mt-4 h-11 w-full rounded-2xl border border-admin-danger/40 text-[13px] font-black text-admin-danger disabled:opacity-60"
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </section>

      <section className="admin-card rounded-3xl p-5">
        <h2 className="text-sm font-black text-app-text">About</h2>
        <dl className="mt-3 grid gap-2.5 text-[12px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Application</dt>
            <dd className="text-right font-bold text-app-text">Alpha Deutsch Admin</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Package</dt>
            <dd className="text-right font-bold text-app-text">com.alphadeutsch.admin</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-app-muted">Version</dt>
            <dd className="text-right font-bold text-app-text">1.0</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
