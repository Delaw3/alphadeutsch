"use client";

import { useEffect } from "react";

/**
 * Native shell behaviour for the admin app: hide the splash screen and make the
 * hardware back button behave like the browser (leave the page; only exit when
 * there is no history left).
 *
 * The status-bar colours are NOT set here any more — `AdminThemeProvider` owns
 * them, so the bar always matches the selected Dark/Light/System theme.
 *
 * Every plugin import is dynamic and guarded, so the same code runs in a browser
 * preview without Capacitor and never blocks rendering.
 */
export function AdminNativeBridge() {
  useEffect(() => {
    let removed = false;
    const cleanups: Array<() => void> = [];

    (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;

        document.documentElement.classList.add("is-native");
        if (Capacitor.getPlatform() === "android") {
          document.documentElement.classList.add("is-native-android");
        }

        const [{ SplashScreen }, { App }] = await Promise.all([
          import("@capacitor/splash-screen"),
          import("@capacitor/app"),
        ]);
        if (removed) return;

        // Status-bar colours belong to AdminThemeProvider (Dark/Light/System).
        SplashScreen.hide().catch(() => {});

        const backListener = await App.addListener("backButton", ({ canGoBack }) => {
          if (canGoBack || window.history.length > 1) {
            window.history.back();
            return;
          }
          App.exitApp().catch(() => {});
        });
        cleanups.push(() => void backListener.remove());
      } catch {
        /* plugin missing: the app shell must still work */
      }
    })();

    return () => {
      removed = true;
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  return null;
}
