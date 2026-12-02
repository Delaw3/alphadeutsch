"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  AdminApiError,
  AdminReauthRequiredError,
  adminForceReauth,
  adminSession,
  adminSignIn,
  adminSignOut,
  setAdminReauthPending,
  type AdminIdentity,
} from "@/lib/admin/admin-api";
import { evaluateAdminGateNow, watchAdminForeground } from "@/lib/admin/admin-foreground";
import { adminTimeOutLabel } from "@/lib/admin/admin-timeout";
import { hydrateAdminSession, persistAdminSession } from "@/lib/admin/admin-session-store";
import { clearStudentPhotoCache } from "@/lib/admin/student-photo-client";

/**
 * Administrator auth state for the admin app.
 *
 * Bootstrap order matters and is the whole auto-lock rule:
 *   1. hydrate the Keystore-backed token + background timestamp,
 *   2. evaluate the gate (returned after the configured limit => reauth),
 *   3. only then validate the token with the server.
 *
 * States:
 *   loading       — secure storage/server probe in flight
 *   anonymous     — no usable session (also after an away-triggered reset)
 *   authenticated — server-validated administrator
 *   unavailable   — server unreachable; nothing is granted, retry offered
 */

export type AdminAuthState = "loading" | "anonymous" | "authenticated" | "unavailable";

export const ADMIN_AWAY_NOTICE = `You were away for ${adminTimeOutLabel()} or more, so your session was closed. Please sign in again.`;

type AdminAuthContextValue = {
  state: AdminAuthState;
  admin: AdminIdentity | null;
  expiresAt: number | null;
  notice: string;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
};

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<AdminAuthState>("loading");
  const [admin, setAdmin] = useState<AdminIdentity | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const resetLocal = useCallback(async () => {
    await adminForceReauth();
    // Cached passport photos are session data: drop them with the session.
    clearStudentPhotoCache();
    setAdmin(null);
    setExpiresAt(null);
    setState("anonymous");
    router.replace("/login");
  }, [router]);

  const bootstrap = useCallback(async () => {
    setState("loading");
    await hydrateAdminSession();
    const gate = await evaluateAdminGateNow();

    if (gate === "anonymous") {
      setState("anonymous");
      return;
    }
    if (gate === "reauth-required") {
      setNotice(ADMIN_AWAY_NOTICE);
      await resetLocal();
      return;
    }

    try {
      const data = await adminSession();
      setAdmin(data.admin);
      setExpiresAt(data.expiresAt);
      setState("authenticated");
    } catch (error) {
      if (error instanceof AdminReauthRequiredError || (error instanceof AdminApiError && error.status === 401)) {
        setNotice("Your session ended. Please sign in again.");
        await resetLocal();
        return;
      }
      // Network/server problem: grant nothing, keep the stored token for a retry.
      setState("unavailable");
    }
  }, [resetLocal]);

  useEffect(() => {
    void bootstrap();
    const stop = watchAdminForeground(() => {
      setNotice(ADMIN_AWAY_NOTICE);
      void resetLocal();
    });
    return stop;
  }, [bootstrap, resetLocal]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await adminSignIn(email.trim(), password);
      try {
        await persistAdminSession(result.sessionToken);
      } catch (error) {
        // Keystore unavailable: the session still works in memory for this run.
        console.error("[admin] token not persisted to secure storage", error);
      }
      setAdminReauthPending(false);
      setAdmin(result.admin);
      setExpiresAt(result.expiresAt);
      setNotice("");
      setState("authenticated");
      router.replace("/dashboard");
    },
    [router],
  );

  const signOut = useCallback(async () => {
    await adminSignOut();
    clearStudentPhotoCache();
    setAdmin(null);
    setExpiresAt(null);
    setNotice("");
    setState("anonymous");
    router.replace("/login");
  }, [router]);

  return (
    <AdminAuthContext.Provider value={{ state, admin, expiresAt, notice, signIn, signOut, retry: bootstrap }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error("useAdminAuth must be used inside <AdminProvider>");
  return ctx;
}
