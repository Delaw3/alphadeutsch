"use client";

import {
  Award,
  Bell,
  BellOff,
  BookOpen,
  Home,
  MoreHorizontal,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { normalizePathname } from "@/lib/routes";

/**
 * Shared chrome for every authenticated admin screen: brand header with refresh
 * and a notifications bell, the page body, and the bottom tab bar.
 *
 * The header is a floating card rather than a flush bar: it keeps the app's
 * rounded surface language, and its backing tint/blur only appears once content
 * scrolls beneath it (so the resting screen stays clean). The subtitle follows
 * the current section, and the brand is a way back to the dashboard.
 *
 * Sign-out deliberately lives in More → Security (a destructive, rare action does
 * not belong next to the frequent ones), so the header keeps only refresh and
 * notifications.
 *
 * The refresh affordance is contributed by whichever screen owns the data (today
 * only the dashboard), so the header stays identical everywhere.
 */

const NAV = [
  { href: "/dashboard", label: "Dashboard", Icon: Home },
  { href: "/students", label: "Students", Icon: Users },
  { href: "/courses", label: "Courses", Icon: BookOpen },
  { href: "/results", label: "Results", Icon: Award },
  { href: "/more", label: "More", Icon: MoreHorizontal },
] as const;

type HeaderAction = { onRefresh: () => void; busy: boolean };

const HeaderActionContext = createContext<{
  setAction: (action: HeaderAction | null) => void;
} | null>(null);

/** Registers the header refresh button for the calling screen. */
export function useAdminRefreshAction(onRefresh: () => void, busy = false): void {
  const context = useContext(HeaderActionContext);

  useEffect(() => {
    if (!context) return;
    context.setAction({ onRefresh, busy });
    return () => context.setAction(null);
  }, [context, onRefresh, busy]);
}

/** Notifications sheet — honest empty state, no invented counts or items. */
function NotificationsSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30">
      <button
        type="button"
        aria-label="Close notifications"
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-black/50"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-md rounded-t-3xl border-t border-app-border bg-app-surface px-5 pb-[calc(1.25rem_+_env(safe-area-inset-bottom))] pt-3"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-app-border" aria-hidden />
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-black text-app-text">Notifications</h2>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Close notifications"
            className="focus-ring grid h-9 w-9 place-items-center rounded-full border border-app-border text-app-muted"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center gap-2 pb-2 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
            <BellOff size={22} aria-hidden />
          </span>
          <p className="text-[13px] font-bold text-app-text">You&apos;re all caught up</p>
          <p className="max-w-[17rem] text-[11px] leading-5 text-app-muted">
            Alerts about registrations, payments and results will appear here in a later release.
          </p>
        </div>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const path = normalizePathname(usePathname() ?? "/");
  const [action, setActionState] = useState<HeaderAction | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // Name the screen you are actually on, instead of a static role label.
  const section = NAV.find(({ href }) => path === href || path.startsWith(`${href}/`))?.label;

  // The floating header only needs a backing once content can pass behind it.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Identity-stable setter: re-registering the same handler/busy must not loop.
  const setAction = useCallback((next: HeaderAction | null) => {
    setActionState((previous) => {
      if (previous === next) return previous;
      if (!previous || !next) return next;
      if (previous.onRefresh === next.onRefresh && previous.busy === next.busy) return previous;
      return next;
    });
  }, []);

  // Escape closes the notifications sheet.
  useEffect(() => {
    if (!notificationsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [notificationsOpen]);

  const contextValue = useMemo(() => ({ setAction }), [setAction]);

  return (
    <HeaderActionContext.Provider value={contextValue}>
      <div className="admin-app min-h-dvh bg-app-bg text-app-text">
        <header
          className={`sticky top-0 z-20 px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+3rem)] transition-colors duration-200 ${
            scrolled ? "bg-app-bg/85 backdrop-blur-md" : "bg-transparent"
          }`}
        >
          <div className="admin-card mx-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-3.5 py-3">
            <Link
              href="/dashboard"
              className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-xl transition-opacity hover:opacity-80 active:opacity-70"
            >
              <img
                src="/brand/logo-256.png"
                alt=""
                width={40}
                height={40}
                className="h-10 w-10 shrink-0 rounded-xl"
              />
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-black leading-tight text-app-text">
                  Alpha Deutsch
                </span>
                <span className="block truncate text-[11px] leading-tight text-app-muted">
                  {section ?? "Admin"}
                </span>
              </span>
            </Link>

            {action ? (
              <button
                type="button"
                onClick={action.onRefresh}
                disabled={action.busy}
                aria-label="Refresh"
                title="Refresh"
                className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-full border border-app-border text-app-muted transition-colors hover:bg-app-surface-2 disabled:opacity-60"
              >
                <RefreshCw size={16} className={action.busy ? "animate-spin" : undefined} aria-hidden />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="Notifications"
              aria-haspopup="dialog"
              aria-expanded={notificationsOpen}
              title="Notifications"
              className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-full border border-app-border text-app-text transition-colors hover:bg-app-surface-2"
            >
              <Bell size={17} aria-hidden />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-md px-4 pb-[calc(6.25rem_+_env(safe-area-inset-bottom))] pt-4">
          {children}
        </main>

        <nav
          aria-label="Admin sections"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-app-border bg-app-surface/95 backdrop-blur"
        >
          <ul className="mx-auto flex w-full max-w-md items-stretch gap-1 px-2 pt-1.5 pb-[calc(0.5rem_+_env(safe-area-inset-bottom))]">
            {NAV.map(({ href, label, Icon }) => {
              const active = path === href || path.startsWith(`${href}/`);
              return (
                <li key={href} className="flex-1">
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`focus-ring flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[10px] font-bold transition-colors ${
                      active
                        ? "bg-admin-gold-soft text-app-accent"
                        : "text-app-muted hover:text-app-text"
                    }`}
                  >
                    <Icon size={20} strokeWidth={active ? 2.4 : 2} aria-hidden />
                    <span className="leading-none">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {notificationsOpen ? (
          <NotificationsSheet onClose={() => setNotificationsOpen(false)} />
        ) : null}
      </div>
    </HeaderActionContext.Provider>
  );
}
