"use client";

import { BookOpen } from "lucide-react";

import { AdminComingSoon } from "@/components/admin/AdminComingSoon";

/** Courses section (placeholder — no figures are invented). */
export default function AdminCoursesPage() {
  return (
    <AdminComingSoon
      icon={<BookOpen size={20} aria-hidden />}
      title="Courses"
      description="Manage the course catalogue that the student app and website read from."
      points={[
        "Review every course, price and level",
        "Control which courses are open for registration",
        "See how many registrations each course carries",
      ]}
    />
  );
}
