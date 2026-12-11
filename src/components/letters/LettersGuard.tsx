"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getPrefs } from "@/lib/supply/prefs";

/** The letters pages, or a note while «كتب التخويل» is switched off in the station's features. */
export function LettersGuard({ children }: { children: ReactNode }) {
  const [on, setOn] = useState<boolean | null>(null);
  // Station settings live on this device: read once mounted.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOn(getPrefs().letters), []);
  if (on === null) return null;
  if (!on) return <p className="text-sm text-muted" data-testid="letters-off">كتب التخويل مطفأة — <a href="/station/settings#features" className="text-brand-dark underline">شغّلها من الميزات</a>.</p>;
  return <>{children}</>;
}
