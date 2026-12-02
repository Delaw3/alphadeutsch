"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  ADMIN_DARK_MEDIA_QUERY,
  ADMIN_THEME_BACKGROUND,
  applyAdminTheme,
  parseAdminThemePreference,
  readAdminThemePreference,
  writeAdminThemePreference,
  type AdminThemePreference,
  type ResolvedAdminTheme,
} from "@/lib/admin/admin-theme";
import { syncStatusBarTheme } from "@/lib/status-bar-theme";

/**
 * Admin theme provider — the single owner of Dark / Light / System.
 *
 * The pre-paint script in `layout.admin.tsx` has already put the right class on
 * <html> before the first frame; this provider keeps React state in step, reacts
 * to device appearance changes while "system" is selected, persists the choice,
 * and mirrors the result to the native status bar and the PWA theme colour.
 *
 * It is deliberately independent of `AdminProvider` (auth): switching themes can
 * never touch the token, the session or the background auto-lock rule.
 */

type AdminThemeContextValue = {
  preference: AdminThemePreference;
  resolved: ResolvedAdminTheme;
  setPreference: (preference: AdminThemePreference) => void;
};

const AdminThemeContext = createContext<AdminThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(ADMIN_DARK_MEDIA_QUERY).matches;
}

function themeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function AdminThemeProvider({ children }: { children: ReactNode }) {
  // "system" until the stored value is read, which is also the documented default.
  const [preference, setPreferenceState] = useState<AdminThemePreference>("system");
  const [resolved, setResolved] = useState<ResolvedAdminTheme>("dark");

  const apply = useCallback((next: AdminThemePreference): ResolvedAdminTheme => {
    const applied = applyAdminTheme(document.documentElement, next, systemPrefersDark());
    setResolved(applied);

    // Native status bar (no-op in a browser) + browser chrome colour.
    void syncStatusBarTheme(applied === "dark");
    try {
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", ADMIN_THEME_BACKGROUND[applied]);
    } catch {
      /* ignore: purely cosmetic */
    }
    return applied;
  }, []);

  // Hydrate once from storage (the pre-paint script already applied the class).
  useEffect(() => {
    const stored = readAdminThemePreference(themeStorage());
    setPreferenceState(stored);
    apply(stored);
  }, [apply]);

  // Follow the device while "system" is selected — no reload, no remount.
  useEffect(() => {
    if (preference !== "system") return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(ADMIN_DARK_MEDIA_QUERY);
    const onChange = () => apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference, apply]);

  const setPreference = useCallback(
    (next: AdminThemePreference) => {
      const preferenceToApply = parseAdminThemePreference(next);
      setPreferenceState(preferenceToApply);
      writeAdminThemePreference(themeStorage(), preferenceToApply);
      apply(preferenceToApply);
    },
    [apply],
  );

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );

  return <AdminThemeContext.Provider value={value}>{children}</AdminThemeContext.Provider>;
}

export function useAdminTheme(): AdminThemeContextValue {
  const context = useContext(AdminThemeContext);
  if (!context) throw new Error("useAdminTheme must be used inside <AdminThemeProvider>");
  return context;
}
