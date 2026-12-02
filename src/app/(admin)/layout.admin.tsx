import type { ReactNode } from "react";

import { AdminGuard } from "@/components/admin/AdminGuard";
import { AdminShell } from "@/components/admin/AdminShell";

/**
 * Layout for every authenticated admin screen (dashboard, students, courses,
 * results, more).
 *
 * Named `layout.admin.tsx` so only the admin build compiles it. The guard never
 * mounts the shell while a session is unverified or reauthentication is pending;
 * the shell supplies the brand header, the logout action and the bottom tabs.
 *
 * `/login` deliberately lives OUTSIDE this group (`src/app/login`) so it is never
 * wrapped by the guard.
 */
export default function AdminProtectedLayout({ children }: { children: ReactNode }) {
  return (
    <AdminGuard>
      <AdminShell>{children}</AdminShell>
    </AdminGuard>
  );
}
