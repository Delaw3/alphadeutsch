"use client";

import { Award } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/AdminComingSoon";

/** Results section (placeholder — no figures are invented). */
export default function AdminResultsPage() {
  return (
    <AdminComingSoon
      icon={<Award size={20} aria-hidden />}
      title="Results"
      description="Review published results and the slips students see in the app."
      points={[
        "Search results by student or course sitting",
        "Check per-skill scores, grades and totals",
        "Confirm which results are visible to students",
      ]}
    />
  );
}
