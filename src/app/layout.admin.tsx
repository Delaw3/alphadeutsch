import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AdminNativeBridge } from "@/components/admin/AdminNativeBridge";
import { AdminProvider } from "@/components/admin/AdminProvider";
import { AdminThemeProvider } from "@/components/admin/AdminThemeProvider";
import { adminThemeInitScript } from "@/lib/admin/admin-theme";
import { siteConfig } from "@/lib/constants";
import "./globals.css";

/**
 * Root layout of the ADMIN app only.
 *
 * This file is named `layout.admin.tsx`, so it is compiled exclusively by the
 * admin build (`BUILD_TARGET=mobile-admin`, see next.config.ts). The student
 * website/APK keeps using `src/app/layout.tsx` and is unaffected.
 *
 * Theme: the class on <html> is no longer hardcoded. An inline script runs before
 * the first paint and applies the stored preference (dark / light / system), so
 * there is never a flash of the wrong theme; `AdminThemeProvider` then keeps it
 * live and persists changes.
 */

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  applicationName: "Alpha Deutsch Admin",
  title: {
    default: "Alpha Deutsch Admin",
    template: "%s | Alpha Deutsch Admin",
  },
  description: "Administrator console for the Alpha Deutsch platform.",
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/favicon.ico?v=2", sizes: "any" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  // Browser/PWA chrome before the provider takes over (it updates this meta tag
  // as soon as the stored preference is known).
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0e17" },
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
  ],
};

export default function AdminRootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: adminThemeInitScript() }} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Alpha Deutsch Admin" />
      </head>
      <body suppressHydrationWarning>
        <div className="admin-app mobile-app-shell min-h-dvh bg-app-bg text-app-text">
          <AdminThemeProvider>
            <AdminProvider>{children}</AdminProvider>
          </AdminThemeProvider>
          <AdminNativeBridge />
        </div>
      </body>
    </html>
  );
}
