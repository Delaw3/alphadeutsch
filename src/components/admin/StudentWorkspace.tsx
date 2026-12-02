"use client";

import { useState } from "react";

import { AdminSheet } from "@/components/admin/AdminSheet";
import { SHEET_TITLE_ID } from "@/components/admin/AdminSheetHeader";
import { StudentDetailsView } from "@/components/admin/StudentDetailsView";
import { StudentResultView } from "@/components/admin/StudentResultView";
import { StudentResultsView } from "@/components/admin/StudentResultsView";
import type {
  AdminResultDocument,
  AdminStudent,
  AdminStudentDetail,
} from "@/lib/admin/admin-api";

type WorkspaceView = "details" | "results" | "result";

/**
 * One animated sheet with three internal views:
 *   details -> results list -> focused result
 *
 * Nested views use the back arrow to step out; the X always closes the whole
 * workspace. Keeping one sheet means there is only one backdrop/scroll lock.
 */
export function StudentWorkspace({
  student,
  onClose,
  onStudentUpdated,
}: {
  student: AdminStudent;
  onClose: () => void;
  onStudentUpdated: (student: AdminStudentDetail) => void;
}) {
  const [view, setView] = useState<WorkspaceView>("details");
  const [selectedResult, setSelectedResult] = useState<AdminResultDocument | null>(null);

  return (
    <AdminSheet labelledBy={SHEET_TITLE_ID} onClose={onClose}>
      {(dismiss) => {
        if (view === "details") {
          return (
            <StudentDetailsView
              student={student}
              onClose={dismiss}
              onViewResults={() => setView("results")}
              onStudentUpdated={onStudentUpdated}
            />
          );
        }

        if (view === "results") {
          return (
            <StudentResultsView
              student={student}
              onBack={() => setView("details")}
              onClose={dismiss}
              onOpenResult={(result) => {
                setSelectedResult(result);
                setView("result");
              }}
            />
          );
        }

        if (selectedResult) {
          return (
            <StudentResultView
              student={student}
              result={selectedResult}
              onBack={() => setView("results")}
              onClose={dismiss}
              onResultUpdated={(result) => setSelectedResult(result)}
            />
          );
        }

        return null;
      }}
    </AdminSheet>
  );
}
