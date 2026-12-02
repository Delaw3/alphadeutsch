"use client";

import type { ReactNode } from "react";

/**
 * Shared placeholder for admin sections that are not part of this release yet.
 *
 * It shows no figures on purpose: nothing here is hardcoded or invented, and the
 * screen states plainly that the data arrives with the next phase.
 */
export function AdminComingSoon({
  icon,
  title,
  description,
  points,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  points: string[];
}) {
  return (
    <div className="grid gap-4">
      <section className="admin-card admin-hero rounded-3xl p-5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-admin-gold-soft text-app-accent">
          {icon}
        </span>
        <h1 className="mt-3 text-xl font-black leading-tight text-app-text">{title}</h1>
        <p className="mt-1.5 text-[12px] leading-5 text-app-muted">{description}</p>
      </section>

      <section className="admin-card rounded-3xl p-5">
        <h2 className="text-sm font-black text-app-text">Planned for this section</h2>
        <ul className="mt-3 grid gap-2.5">
          {points.map((point) => (
            <li key={point} className="flex items-start gap-2 text-[12px] leading-5 text-app-muted">
              <span
                aria-hidden
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-app-accent"
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-xl bg-app-surface-2 px-3 py-2 text-[11px] leading-5 text-app-muted">
          Not available in this release. No placeholder figures are shown — the numbers will come
          from the existing backend when the section is implemented.
        </p>
      </section>
    </div>
  );
}
