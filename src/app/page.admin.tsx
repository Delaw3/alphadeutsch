"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { AdminSplash } from "@/components/admin/AdminPanels";
import { useAdminAuth } from "@/components/admin/AdminProvider";

/**
 * Android launch entry (`index.html`).
 *
 * The what-to-show decision is NOT made here: the provider has already hydrated
 * secure storage and applied the background auto-lock rule. This screen only forwards to
 * the dashboard or the login screen, so a cold start after the process was
 * killed can never land on a protected screen.
 */
export default function AdminEntryPage() {
  const { state } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (state === "authenticated") router.replace("/dashboard");
    else if (state === "anonymous" || state === "unavailable") router.replace("/login");
  }, [state, router]);

  return <AdminSplash label="Starting…" />;
}
