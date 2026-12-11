"use client";

import type { LucideIcon } from "lucide-react";

/** The sales board's field styles. */
export const inp = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
export const box = "rounded-lg border border-line bg-surface px-2 py-1.5 text-sm tabular-nums outline-none focus:border-brand";
export const small = `w-full ${box}`;

/** Card header — icon tile + title + hint, matching the sidebar style. */
export function PanelTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-light text-brand-dark">
        <Icon className="size-4" />
      </span>
      <div className="leading-tight">
        <div className="text-sm font-bold">{title}</div>
        {hint && <div className="text-[11px] text-muted">{hint}</div>}
      </div>
    </div>
  );
}
