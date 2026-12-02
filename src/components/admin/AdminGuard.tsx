"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { useAdminAuth } from "@/components/admin/AdminProvider";
import { AdminPanel, AdminSplash } from "@/components/admin/AdminPanels";

/**
 * Route guard for every authenticated admin screen.
 *
 * Server-side authorization still happens on each API call — this guard only
 * decides what may be *rendered*. While reauthentication is required (or the
 * session is being checked) protected children are never mounted, so no
 * protected request can be fired from a half-dead screen.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { state, retry, signOut } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (state === "anonymous") router.replace("/login");
  }, [state, router]);

  if (state === "authenticated") return <>{children}</>;

  if (state === "unavailable") {
    return (
      <AdminPanel>
        <div className="grid gap-4 text-center">
          <h2 className="text-lg font-black text-app-text">Cannot reach the server</h2>
          <p className="text-[13px] leading-6 text-app-muted">
            Check the connection and try again. Nothing was granted while the server was unreachable.
          </p>
          <button
            type="button"
            onClick={() => void retry()}
            className="focus-ring min-h-[48px] w-full rounded-2xl bg-app-accent px-4 text-sm font-black text-app-on-accent"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="focus-ring min-h-[44px] w-full rounded-2xl border border-app-border px-4 text-[13px] font-bold text-app-muted"
          >
            Sign out
          </button>
        </div>
      </AdminPanel>
    );
  }

  return <AdminSplash label={state === "anonymous" ? "Redirecting…" : "Checking session…"} />;
}
