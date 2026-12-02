"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Animated bottom sheet shared by the admin app.
 *
 * - The backdrop fades while the panel rises with a slight scale; closing
 *   reverses the same transition before the caller unmounts it.
 * - Escape, the backdrop and any "close" action rendered by the caller dismiss
 *   it through `requestClose`.
 * - Body scrolling is locked; the caller restores focus where appropriate.
 *
 * `children` receives the dismiss function so nested views can render their own
 * close icon without duplicating the animation logic.
 */
export function AdminSheet({
  labelledBy,
  onClose,
  children,
  className = "",
}: {
  /** id of the <h2> inside the sheet's current view. */
  labelledBy: string;
  onClose: () => void;
  children: (requestClose: () => void) => ReactNode;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);
  const closingRef = useRef(false);
  const unmountTimer = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setVisible(false);
    unmountTimer.current = window.setTimeout(onClose, 320);
  }, [onClose]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVisible(true));

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (unmountTimer.current !== null) window.clearTimeout(unmountTimer.current);
    };
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={requestClose}
        className={`absolute inset-0 h-full w-full bg-black/55 backdrop-blur-sm transition-opacity duration-300 motion-reduce:transition-none ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-app-border bg-app-surface px-5 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-20px_60px_rgba(0,0,0,0.32)] transition-[translate,scale,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none ${
          visible ? "translate-y-0 scale-100 opacity-100" : "translate-y-8 scale-[0.98] opacity-0"
        } ${className}`}
      >
        <div className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-app-border" aria-hidden />
        {children(requestClose)}
      </div>
    </div>
  );
}
