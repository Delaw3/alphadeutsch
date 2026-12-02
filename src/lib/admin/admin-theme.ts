/**
 * Admin theme model — pure, DOM-free helpers.
 *
 * The admin app has one visual switch (`.dark` on <html>): the semantic tokens in
 * globals.css flip with it, so every admin screen follows the same theme with no
 * per-component colour branches.
 *
 * Three preferences are supported: "dark", "light" and "system". "system" follows
 * `prefers-color-scheme` live. The choice is stored under its own key — separate
 * from authentication (tokens live in the Android Keystore, never here) — because
 * a theme is not a secret and must be readable synchronously before first paint to
 * avoid a flash of the wrong colours.
 *
 * These functions take their environment as arguments (storage, media result,
 * root element) so they can be unit-tested in Node.
 */

export const ADMIN_THEME_STORAGE_KEY = "alphadeutsch-admin-theme";
export const ADMIN_THEME_ATTRIBUTE = "data-admin-theme";
export const ADMIN_THEME_PREFERENCE_ATTRIBUTE = "data-admin-theme-preference";
export const ADMIN_DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

export type AdminThemePreference = "dark" | "light" | "system";
export type ResolvedAdminTheme = "dark" | "light";

/** Matches `--app-bg` in globals.css, used for the native status bar. */
export const ADMIN_THEME_BACKGROUND: Record<ResolvedAdminTheme, string> = {
  dark: "#0a0e17",
  light: "#f6f7f9",
};

export const ADMIN_THEME_OPTIONS: ReadonlyArray<{
  value: AdminThemePreference;
  label: string;
  description: string;
}> = [
  { value: "system", label: "System", description: "Follow the device appearance" },
  { value: "light", label: "Light", description: "Light surfaces, gold accents" },
  { value: "dark", label: "Dark", description: "Navy surfaces, gold accents" },
];

type ThemeStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

type ThemeRoot = {
  classList: { toggle(token: string, force?: boolean): boolean };
  setAttribute(name: string, value: string): void;
};

export function isAdminThemePreference(value: unknown): value is AdminThemePreference {
  return value === "dark" || value === "light" || value === "system";
}

/** Anything unrecognised (or absent) falls back to "system". */
export function parseAdminThemePreference(value: unknown): AdminThemePreference {
  return isAdminThemePreference(value) ? value : "system";
}

export function resolveAdminTheme(
  preference: AdminThemePreference,
  systemPrefersDark: boolean,
): ResolvedAdminTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemPrefersDark ? "dark" : "light";
}

/** Reads the saved preference; never throws (private mode, blocked storage…). */
export function readAdminThemePreference(store: ThemeStore | null | undefined): AdminThemePreference {
  if (!store) return "system";
  try {
    return parseAdminThemePreference(store.getItem(ADMIN_THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

/** Persists the preference. Returns false when the store refused it. */
export function writeAdminThemePreference(
  store: ThemeStore | null | undefined,
  preference: AdminThemePreference,
): boolean {
  if (!store) return false;
  try {
    store.setItem(ADMIN_THEME_STORAGE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

/**
 * Applies the resolved theme to the document root and returns it.
 * `classList.toggle(token, force)` is what the pre-paint script uses too, so the
 * React state and the pre-paint state can never disagree.
 */
export function applyAdminTheme(
  root: ThemeRoot,
  preference: AdminThemePreference,
  systemPrefersDark: boolean,
): ResolvedAdminTheme {
  const resolved = resolveAdminTheme(preference, systemPrefersDark);
  root.classList.toggle("dark", resolved === "dark");
  root.setAttribute(ADMIN_THEME_ATTRIBUTE, resolved);
  root.setAttribute(ADMIN_THEME_PREFERENCE_ATTRIBUTE, preference);
  return resolved;
}

/**
 * Pre-paint script for the admin layout.
 *
 * Runs before the first paint, so the correct theme is already on <html> when the
 * WebView renders — no flash of the wrong colours, and no dependency on React
 * having hydrated. Kept in one place with the constants above.
 */
export function adminThemeInitScript(): string {
  const key = JSON.stringify(ADMIN_THEME_STORAGE_KEY);
  const query = JSON.stringify(ADMIN_DARK_MEDIA_QUERY);
  const attr = JSON.stringify(ADMIN_THEME_ATTRIBUTE);
  const prefAttr = JSON.stringify(ADMIN_THEME_PREFERENCE_ATTRIBUTE);
  return (
    "(function(){try{" +
    `var KEY=${key};` +
    "var raw=null;try{raw=window.localStorage.getItem(KEY);}catch(e){}" +
    'var pref=raw==="dark"||raw==="light"?raw:"system";' +
    `var dark=pref==="dark"||(pref==="system"&&!!window.matchMedia&&window.matchMedia(${query}).matches);` +
    "var root=document.documentElement;" +
    'root.classList.toggle("dark",dark);' +
    `root.setAttribute(${attr},dark?"dark":"light");` +
    `root.setAttribute(${prefAttr},pref);` +
    "}catch(e){}})();"
  );
}
