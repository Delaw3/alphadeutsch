"use client";

import { useEffect, useRef, useState } from "react";

import { initials } from "@/lib/admin/admin-format";
import { cachedStudentPhoto, loadStudentPhoto } from "@/lib/admin/student-photo-client";

/**
 * Student passport photo with a graceful fallback.
 *
 * - Loads only when the avatar scrolls into view (`IntersectionObserver`, 200 px
 *   pre-roll), so a long directory does not fire dozens of image requests.
 * - The bytes come from the Bearer-protected admin route via an object URL (an
 *   `<img>` cannot send the Authorization header).
 * - Shows initials when the student has no photo on file or the portal is
 *   unreachable — never a broken image.
 */
export function StudentAvatar({
  studentId,
  name,
  className = "",
  sizeClass = "h-11 w-11",
  onOpenPhoto,
}: {
  studentId: number;
  name: string;
  className?: string;
  /** Avatar dimensions; keep in one class so callers never fight the base size. */
  sizeClass?: string;
  /** Called with the cached object URL when the photo is tapped. */
  onOpenPhoto?: (photoUrl: string, label: string) => void;
}) {
  const holder = useRef<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [photo, setPhoto] = useState<string | null>(() => cachedStudentPhoto(studentId));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (photo) return;
    const node = holder.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [photo]);

  useEffect(() => {
    if (!visible || photo || failed) return;
    let cancelled = false;
    loadStudentPhoto(studentId)
      .then((objectUrl) => {
        if (!cancelled) setPhoto(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, photo, failed, studentId]);

  return (
    <span
      ref={holder}
      aria-hidden
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-app-border bg-app-surface-2 ${sizeClass} ${className}`}
    >
      {photo ? (
        <button
          type="button"
          onClick={() => onOpenPhoto?.(photo, name)}
          aria-label={`View passport photo of ${name}`}
          title="View passport photo"
          className="focus-ring h-full w-full"
        >
          <img
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        </button>
      ) : failed ? (
        <span className="text-[11px] font-black text-app-accent">{initials(name)}</span>
      ) : (
        <span className="h-full w-full animate-pulse bg-app-surface-2" />
      )}
    </span>
  );
}
