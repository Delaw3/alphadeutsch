"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/**
 * Full-screen passport-photo viewer.
 *
 * Accessibility: `role="dialog"` + `aria-modal`, focus moves to the close button,
 * Escape closes it, the backdrop is a real button, and background scrolling is
 * locked while it is open. The caller restores focus to the avatar that opened it.
 *
 * The image source is the already-downloaded object URL, so opening the viewer
 * costs no extra request.
 */
export function PhotoLightbox({
  src,
  label,
  onClose,
}: {
  src: string;
  label: string;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Passport photo of ${label}`}
      className="fixed inset-0 z-50 flex items-center justify-center p-5"
    >
      <button
        type="button"
        aria-label="Close photo"
        onClick={onClose}
        tabIndex={-1}
        className="absolute inset-0 h-full w-full bg-black/85 backdrop-blur-sm"
      />

      <div className="relative z-10 w-full max-w-sm">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close photo"
          title="Close"
          className="focus-ring absolute -top-12 right-0 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur"
        >
          <X size={18} aria-hidden />
        </button>

        <img
          src={src}
          alt={`Passport photo of ${label}`}
          className="max-h-[68vh] w-full rounded-3xl border border-white/15 bg-app-surface-2 object-contain"
        />
        <p className="mt-3 truncate text-center text-[12px] font-bold text-white/85">{label}</p>
      </div>
    </div>
  );
}
