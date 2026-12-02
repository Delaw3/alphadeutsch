"use client";

import { Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { AdminAlert, AdminNotice, AdminPanel, AdminSplash } from "@/components/admin/AdminPanels";
import { useAdminAuth } from "@/components/admin/AdminProvider";
import { PasswordInput } from "@/components/mobile/PasswordInput";
import { AdminApiError } from "@/lib/admin/admin-api";
import { adminTimeOutLabel } from "@/lib/admin/admin-timeout";

/**
 * Administrator sign-in (admin app only).
 *
 * Deliberately minimal: two icon fields, one action, one short security note.
 * There is no sign-up, no "create account" and no password reset — administrators
 * are provisioned in the platform's own records and authorized server-side.
 *
 * Smart touches: autofocus, Caps-Lock detection, errors clear as you type,
 * the action stays disabled until both fields are usable, and the button shows
 * progress so a slow server never looks like a dead tap.
 */
export default function AdminLoginPage() {
  const { state, notice, signIn } = useAdminAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [capsLock, setCapsLock] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (state === "authenticated") router.replace("/dashboard");
  }, [state, router]);

  if (state === "loading") return <AdminSplash label="Checking session…" />;
  if (state === "authenticated") return <AdminSplash label="Opening console…" />;

  const canSubmit = email.includes("@") && password.length > 0 && !submitting;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setError("");
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err: unknown) {
      if (err instanceof AdminApiError) {
        setError(
          err.code === "admin-migration-disabled"
            ? "Administrator sign-in is not enabled yet. The platform owner must confirm the legacy password formula first."
            : err.message,
        );
      } else {
        setError("Sign-in failed. Please try again.");
      }
      setPassword("");
      setCapsLock(false);
      setSubmitting(false);
    }
  }

  return (
    <AdminPanel>
      <form onSubmit={handleSubmit} noValidate className="grid gap-3">
        {notice ? <AdminNotice>{notice}</AdminNotice> : null}
        {error ? <AdminAlert>{error}</AdminAlert> : null}

        <div className="relative">
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            inputMode="email"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            required
            aria-label="Email address"
            aria-invalid={error ? true : undefined}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (error) setError("");
            }}
            placeholder="Email address"
            disabled={submitting}
            className="focus-ring min-h-[50px] w-full rounded-2xl border border-app-border bg-app-surface-2 pl-11 pr-4 text-sm text-app-text placeholder:text-app-muted disabled:opacity-70"
          />
          <Mail
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-app-muted"
          />
        </div>

        <div className="grid gap-1.5">
          <div className="relative">
            <PasswordInput
              id="admin-password"
              autoComplete="current-password"
              required
              aria-label="Password"
              aria-invalid={error ? true : undefined}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError("");
              }}
              onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
              onKeyDown={(event) => setCapsLock(event.getModifierState("CapsLock"))}
              onBlur={() => setCapsLock(false)}
              placeholder="Password"
              disabled={submitting}
              inputClassName="pl-11"
            />
            <Lock
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-app-muted"
            />
          </div>
          {capsLock ? (
            <p className="pl-1 text-[11px] font-semibold text-admin-warning" aria-live="polite">
              Caps Lock is on
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={!canSubmit}
          className="focus-ring mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-app-accent px-4 text-sm font-black text-app-on-accent transition active:scale-[0.99] disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 size={15} className="animate-spin" aria-hidden />
              Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </button>

        <p className="mt-0.5 flex items-center justify-center gap-1.5 text-[11px] text-app-muted">
          <ShieldCheck size={12} aria-hidden />
          Auto-locks after {adminTimeOutLabel()} away
        </p>
      </form>
    </AdminPanel>
  );
}
