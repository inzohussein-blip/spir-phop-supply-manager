"use client";

import type { ReactNode } from "react";

/**
 * The pieces every station's settings page is built from (as in spir-lab-manager's lab station),
 * so they all read the same way: a card with a title (and icon) and one line saying what it is for,
 * then its switches.
 */
export function SettingCard({ title, icon, desc, children, testid, tone }: {
  title: string; icon?: ReactNode; desc?: ReactNode; children: ReactNode; testid?: string; tone?: "warn";
}) {
  return (
    <div className={`rounded-2xl border bg-surface p-5 shadow-[var(--shadow-card)] ${tone === "warn" ? "border-amber-300" : "border-line"}`} data-testid={testid}>
      <div className="flex items-center gap-2 text-sm font-semibold [&>svg]:size-4 [&>svg]:text-brand">{icon}{title}</div>
      {desc && <p className="mt-0.5 text-xs text-muted">{desc}</p>}
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </div>
  );
}

/** A setting that is on or off: its name and what it does, and a switch (a real checkbox drawn as a switch). */
export function Toggle({ checked, onChange, label, desc, testid }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: ReactNode; testid?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {desc && <span className="block text-xs text-muted">{desc}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} data-testid={testid} className="switch mt-0.5" />
    </label>
  );
}

/** Options that belong under a switch (shown while it is on). */
export function SubOptions({ children, grid = false }: { children: ReactNode; grid?: boolean }) {
  return <div className={`border-s-2 border-line ps-4 ${grid ? "grid gap-3 sm:grid-cols-2" : "flex flex-col gap-3"}`}>{children}</div>;
}
