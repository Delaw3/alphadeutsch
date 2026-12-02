"use client";

import { evaluateAdminGate, type AdminGateState } from "@/lib/auth/admin-away";

import { ADMIN_TIME_OUT_MS } from "./admin-timeout";
import {
  clearAdminLeftAt,
  getAdminLeftAt,
  getAdminToken,
  hydrateAdminSession,
  recordAdminBackground,
} from "./admin-session-store";

/**
 * Foreground/background tracking for the admin auto-lock rule.
 *
 * The lock duration is compiled from `ADMIN_TIME_OUT` into the admin bundle (see
 * `./admin-timeout`); this tracker only records the moment the app left and
 * compares it against that configured limit on return.
 *
 * Two independent signals are used, because Android is inconsistent about them:
 *   * `document.visibilitychange` — fires first and synchronously, so the
 *     localStorage mirror is written before the WebView can be suspended,
 *   * `@capacitor/app` `appStateChange` — the authoritative native signal.
 *
 * Nothing is decided by a JS timer: the moment the app left is persisted, and
 * every return (including a cold start after the process was killed) simply
 * compares `now` with that persisted value.
 */

let lastRecordedAt = 0;

/** Hydrates secure storage and evaluates the gate for "right now". */
export async function evaluateAdminGateNow(now = Date.now()): Promise<AdminGateState> {
  await hydrateAdminSession();
  return evaluateAdminGate({
    hasToken: Boolean(getAdminToken()),
    leftAt: getAdminLeftAt(),
    now,
    limitMs: ADMIN_TIME_OUT_MS,
  });
}

/** Called after a successful resume: the away period is over. */
export async function markAdminForeground(): Promise<void> {
  await clearAdminLeftAt();
}

/**
 * Starts watching. Returns a cleanup function.
 * `onReauthRequired` must clear state and route to the login screen.
 */
export function watchAdminForeground(onReauthRequired: () => void): () => void {
  let disposed = false;
  const cleanups: Array<() => void> = [];
  let handling = false;

  const noteBackground = () => {
    const now = Date.now();
    if (now - lastRecordedAt < 1000) return; // visibilitychange + appStateChange both fire
    lastRecordedAt = now;
    void recordAdminBackground(now);
  };

  const evaluateReturn = async () => {
    if (handling) return;
    handling = true;
    try {
      const state = await evaluateAdminGateNow();
      if (state === "reauth-required") {
        onReauthRequired();
        return;
      }
      if (state === "authenticated") await markAdminForeground();
    } finally {
      handling = false;
    }
  };

  const onVisibility = () => {
    if (typeof document === "undefined") return;
    if (document.visibilityState === "hidden") noteBackground();
    else void evaluateReturn();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
    cleanups.push(() => document.removeEventListener("visibilitychange", onVisibility));
  }

  (async () => {
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (!Capacitor.isNativePlatform()) return;
      const { App } = await import("@capacitor/app");
      const handle = await App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) void evaluateReturn();
        else noteBackground();
      });
      if (disposed) {
        void handle.remove();
        return;
      }
      cleanups.push(() => void handle.remove());
    } catch {
      /* plugin unavailable (browser preview): visibilitychange still applies */
    }
  })();

  return () => {
    disposed = true;
    for (const cleanup of cleanups) cleanup();
  };
}
