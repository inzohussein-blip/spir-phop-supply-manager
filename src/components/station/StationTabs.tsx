"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getPrefs, type StationPrefs } from "@/lib/supply/prefs";
import { TAB_GROUPS } from "@/lib/supply/stationTabs";
import { can, permForPath, STAFF_EVENT } from "@/lib/supply/staff";
import { cn } from "@/lib/utils";

/** The tabs above a page that shares a window with others («المستندات»، «المختبرات والديون»،
 *  «المواد والأسعار»). Shown on the list pages themselves, not on a document opened from them. */
export function StationTabs() {
  const path = usePathname();
  const [prefs, setPrefs] = useState<StationPrefs | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    // Station settings live on this device: read once mounted, and again after a sign-in.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefs(getPrefs());
    const on = () => setTick((n) => n + 1);
    window.addEventListener(STAFF_EVENT, on);
    return () => window.removeEventListener(STAFF_EVENT, on);
  }, [path]);
  const group = TAB_GROUPS.find((g) => g.tabs.some((t) => t.href === path));
  if (!group || !prefs) return null;
  void tick;
  const tabs = group.tabs.filter((t) => (!t.on || t.on(prefs)) && (() => { const need = permForPath(t.href); return !need || can(need); })());
  if (tabs.length < 2) return null;
  return (
    <nav className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-line" aria-label="أقسام الصفحة" data-testid="station-tabs">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === path ? "page" : undefined}
          className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm", t.href === path ? "border-brand font-semibold text-brand-dark" : "border-transparent text-muted hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
