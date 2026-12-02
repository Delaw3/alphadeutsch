/**
 * Administrator credential storage for the admin app.
 *
 * Android -> `@aparajita/capacitor-secure-storage` (Android Keystore /
 *            EncryptedSharedPreferences). The token is NEVER written to
 *            localStorage inside the APK.
 * Browser  -> the token is held in memory only (no localStorage), so the web
 *            preview cannot persist an admin token across reloads.
 *
 * Keys are namespaced (`adminToken`, `adminLeftAt`) so the student app's
 * `sessionToken` entry is never read, overwritten or cleared by this app.
 *
 * The background auto-lock rule needs the moment the app left the foreground to survive
 * process death. Two copies are written: the Keystore entry (authoritative) and
 * a localStorage *timestamp only* mirror written synchronously before any await,
 * because Android can kill the WebView before an async native write finishes.
 * On read, the OLDER of the two wins (`mergeAwayTimestamps`), so a partially
 * written or tampered newer value can never extend a session.
 *
 * Tokens and timestamps are never logged.
 */

import { mergeAwayTimestamps } from "@/lib/auth/admin-away";

const TOKEN_KEY = "adminToken";
const LEFT_AT_KEY = "adminLeftAt";
/** Mirror of the background timestamp (never a credential). */
const LEFT_AT_MIRROR_KEY = "alphadeutsch-admin-left-at";

type Mode = "web" | "native";

type NativeStore = {
  get(key: string): Promise<unknown>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<boolean>;
};

let mode: Mode | null = null;
let nativeStore: NativeStore | null = null;
let cachedToken: string | null = null;
let cachedLeftAt: number | null = null;
let hydration: Promise<void> | null = null;

function readMirror(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LEFT_AT_MIRROR_KEY);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeMirror(value: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LEFT_AT_MIRROR_KEY, String(value));
  } catch {
    /* ignore: quota / private mode */
  }
}

function removeMirror(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEFT_AT_MIRROR_KEY);
  } catch {
    /* ignore */
  }
}

async function detectPlatform(): Promise<Mode> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Capacitor.isNativePlatform() ? "native" : "web";
  } catch {
    return "web";
  }
}

async function loadNativeStore(): Promise<NativeStore | null> {
  try {
    const { SecureStorage } = await import("@aparajita/capacitor-secure-storage");
    // Never resolve with the plugin proxy itself: a Capacitor plugin proxy
    // answers every property access (including `then`), so awaiting it throws
    // `"SecureStorage.then()" is not implemented on android`.
    const plugin = SecureStorage as unknown as NativeStore;
    return {
      get: (key) => plugin.get(key),
      set: (key, value) => plugin.set(key, value),
      remove: (key) => plugin.remove(key),
    };
  } catch (err) {
    console.error("[admin-session-store] secure storage unavailable", err);
    return null;
  }
}

async function runHydration(): Promise<void> {
  if (typeof window === "undefined") {
    mode = "web";
    return;
  }

  mode = await detectPlatform();
  cachedLeftAt = readMirror();

  if (mode === "native") {
    nativeStore = await loadNativeStore();
    if (!nativeStore) {
      console.error("[admin-session-store] secure storage unavailable: staying signed out");
      return;
    }
    try {
      const storedToken = await nativeStore.get(TOKEN_KEY);
      if (cachedToken === null) {
        cachedToken = typeof storedToken === "string" && storedToken.length > 0 ? storedToken : null;
      }
      const storedLeftAt = await nativeStore.get(LEFT_AT_KEY);
      const nativeValue = typeof storedLeftAt === "number" ? storedLeftAt : Number(storedLeftAt);
      cachedLeftAt = mergeAwayTimestamps(cachedLeftAt, Number.isFinite(nativeValue) ? nativeValue : null);
    } catch (err) {
      console.error("[admin-session-store] secure storage read failed", err);
    }
    return;
  }

  // Browser preview: the token is memory-only, the background timestamp may be
  // mirrored in localStorage (it is not a credential).
  cachedToken = null;
}

/** Reads the platform store once. Idempotent; safe to await on every launch. */
export function hydrateAdminSession(): Promise<void> {
  if (!hydration) {
    hydration = runHydration().catch((err) => {
      cachedToken = null;
      console.error("[admin-session-store] hydration failed", err);
    });
  }
  return hydration;
}

export function getAdminToken(): string | null {
  return cachedToken;
}

/** Oldest known moment the app left the foreground (null = never left). */
export function getAdminLeftAt(): number | null {
  return cachedLeftAt;
}

/**
 * Persists a freshly issued token. Updates the in-memory copy first so the next
 * request already uses it, then the platform store. Rejects if it could not be
 * persisted (`mode === "native"` and the Keystore write failed).
 */
export async function persistAdminSession(token: string): Promise<void> {
  cachedToken = token;
  await hydrateAdminSession();
  if (mode === "native") {
    if (!nativeStore) {
      throw new Error("[admin-session-store] secure storage unavailable: token kept in memory only");
    }
    await nativeStore.set(TOKEN_KEY, token);
  }
}

/**
 * Records "the app left the foreground now".
 *
 * The localStorage mirror is written synchronously BEFORE awaiting anything, and
 * the Keystore copy is written immediately after. This is what makes the
 * background auto-lock rule survive a killed process.
 */
export async function recordAdminBackground(now = Date.now()): Promise<void> {
  cachedLeftAt = cachedLeftAt === null ? now : Math.min(cachedLeftAt, now);
  writeMirror(cachedLeftAt);
  await hydrateAdminSession();
  if (mode === "native" && nativeStore) {
    try {
      await nativeStore.set(LEFT_AT_KEY, String(cachedLeftAt));
    } catch (err) {
      console.error("[admin-session-store] background timestamp not persisted natively", err);
    }
  }
}

/** Clears the background timestamp once a return has been evaluated. */
export async function clearAdminLeftAt(): Promise<void> {
  cachedLeftAt = null;
  removeMirror();
  await hydrateAdminSession();
  if (mode === "native" && nativeStore) {
    await nativeStore.remove(LEFT_AT_KEY).catch(() => false);
  }
}

/**
 * Removes every local administrator credential. Called on logout AND whenever
 * the background auto-lock rule forces reauthentication, before the login screen shows.
 */
export async function clearAdminSession(): Promise<void> {
  cachedToken = null;
  cachedLeftAt = null;
  removeMirror();
  await hydrateAdminSession();
  if (mode === "native" && nativeStore) {
    try {
      await nativeStore.remove(TOKEN_KEY);
      await nativeStore.remove(LEFT_AT_KEY);
    } catch (err) {
      console.error("[admin-session-store] secure storage clear failed", err);
    }
  }
}
