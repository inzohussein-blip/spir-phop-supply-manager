"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

/**
 * Station appearance (each station's Settings): "auto" follows the site's choice (light unless the
 * welcome page says otherwise), or force light / dark. The choice belongs to one station only — leaving it restores
 * the site-wide behaviour, and every other station keeps its own choice.
 */
export type ThemeMode = "auto" | "light" | "dark";
const EVENT = "local-theme";

function getMode(key: string): ThemeMode {
  try {
    const t = localStorage.getItem(key);
    return t === "dark" || t === "light" ? t : "auto";
  } catch {
    return "auto";
  }
}
export function setMode(key: string, mode: ThemeMode): void {
  try {
    if (mode === "auto") localStorage.removeItem(key);
    else localStorage.setItem(key, mode);
  } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

/** The site-wide choice (same rule as the root layout's pre-paint script): light by default;
 *  dark when chosen, or the computer's own look when «تلقائي» is chosen on the welcome page. */
export const SITE_THEME_KEY = "lab-theme";
function siteDark(): boolean {
  try {
    const t = localStorage.getItem(SITE_THEME_KEY);
    if (t === "dark") return true;
    if (t !== "auto") return false;
  } catch { return false; }
  return !!window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
}
/** The welcome page's choice: light (the default), dark, or the computer's (stored as "auto"). */
function getSiteMode(): ThemeMode {
  try {
    const t = localStorage.getItem(SITE_THEME_KEY);
    return t === "dark" || t === "auto" ? t : "light";
  } catch { return "light"; }
}
function setSiteMode(mode: ThemeMode): void {
  try {
    if (mode === "light") localStorage.removeItem(SITE_THEME_KEY);
    else localStorage.setItem(SITE_THEME_KEY, mode);
  } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}
function apply(dark: boolean) {
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
}

/** Mounted in a station layout: applies its choice, restores the site's on leave. */
export function LocalThemeApplier({ storageKey }: { storageKey: string }) {
  useEffect(() => {
    const run = () => { const m = getMode(storageKey); apply(m === "auto" ? siteDark() : m === "dark"); };
    run();
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    window.addEventListener(EVENT, run);
    mq?.addEventListener?.("change", run);
    return () => {
      window.removeEventListener(EVENT, run);
      mq?.removeEventListener?.("change", run);
      apply(siteDark());
    };
  }, [storageKey]);
  return null;
}

/** Three-way switch for a station's settings page. */
export function LocalThemeSwitch({ storageKey }: { storageKey: string }) {
  const [mode, setModeState] = useState<ThemeMode>("auto");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
  useEffect(() => setModeState(getMode(storageKey)), [storageKey]);
  const opts: { m: ThemeMode; label: string; icon: typeof Sun }[] = [
    { m: "auto", label: "كالصفحة الرئيسية", icon: Monitor },
    { m: "light", label: "فاتح", icon: Sun },
    { m: "dark", label: "غامق", icon: Moon },
  ];
  return (
    <div role="radiogroup" aria-label="مظهر المحطة" className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-canvas p-1">
      {opts.map(({ m, label, icon: Icon }) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => { setModeState(m); setMode(storageKey, m); }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${mode === m ? "bg-brand font-semibold text-white" : "text-muted hover:bg-surface hover:text-ink"}`}
        >
          <Icon className="size-4" /> {label}
        </button>
      ))}
    </div>
  );
}

/**
 * The site-wide appearance (the welcome page): light by default, dark, or «تلقائي» (the computer's).
 * Every station left on «تلقائي» follows it too; a station with its own choice keeps it.
 */
export function SiteThemeSwitch() {
  const [mode, setModeState] = useState<ThemeMode>("light");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved choice after mount
  useEffect(() => setModeState(getSiteMode()), []);
  const opts: { m: ThemeMode; label: string; icon: typeof Sun }[] = [
    { m: "auto", label: "تلقائي", icon: Monitor },
    { m: "light", label: "فاتح", icon: Sun },
    { m: "dark", label: "غامق", icon: Moon },
  ];
  return (
    <div role="radiogroup" aria-label="المظهر" data-testid="site-theme" className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-canvas p-1">
      {opts.map(({ m, label, icon: Icon }) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => { setModeState(m); setSiteMode(m); apply(siteDark()); }}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${mode === m ? "bg-brand font-semibold text-white" : "text-muted hover:bg-surface hover:text-ink"}`}
        >
          <Icon className="size-4" /> {label}
        </button>
      ))}
    </div>
  );
}

/** Settings card with the switch (same look in every station). */
export function ThemeCard({ storageKey, note }: { storageKey: string; note?: string }) {
  return (
    <div className="mb-4 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="mb-1 text-sm font-semibold">مظهر المحطة</div>
      <p className="mb-3 text-xs text-muted">{note ?? "الوضع الغامق يريح العين في المناوبات الليلية. يخص هذه المحطة فقط، والطباعة تبقى بيضاء دائماً."}</p>
      <LocalThemeSwitch storageKey={storageKey} />
    </div>
  );
}
