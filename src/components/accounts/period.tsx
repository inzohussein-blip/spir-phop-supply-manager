"use client";

import { useEffect, useState } from "react";
import { HelpCircle } from "lucide-react";
import { readLS, writeLS, todayYmd } from "@/lib/local/util";
import { getAccountsPrefs } from "@/lib/local/stationPrefs";
import { xlsx, type Cell } from "@/lib/xlsx";

/**
 * One period for the whole accounts station (اليوم / الأسبوع / الشهر / السنة / كل الفترات / من—إلى):
 * chosen once at the top, applied to every tab, and remembered on this device.
 */
export type PeriodKey = "today" | "week" | "month" | "year" | "all" | "custom";
export interface Period { key: PeriodKey; from: string; to: string }
export const PERIODS: [PeriodKey, string][] = [["today", "اليوم"], ["week", "الأسبوع"], ["month", "الشهر"], ["year", "السنة"], ["all", "كل الفترات"], ["custom", "من — إلى"]];
const KEY = "accounts.period.v1";
const EVENT = "accounts-period";

const minus = (ymd: string, days: number) => { const d = new Date(`${ymd}T00:00:00`); d.setDate(d.getDate() - days); return d.toLocaleDateString("en-CA"); };
/** The dates a period covers ("" from: from the start). */
export function periodRange(p: Period, now = todayYmd()): { from: string; to: string } {
  switch (p.key) {
    case "today": return { from: now, to: now };
    case "week": return { from: minus(now, 6), to: now };
    case "month": return { from: `${now.slice(0, 8)}01`, to: now };
    case "year": return { from: `${now.slice(0, 4)}-01-01`, to: now };
    case "all": return { from: "", to: "" };
    default: return { from: p.from, to: p.to };
  }
}
function initial(): Period {
  const saved = readLS<Period | null>(KEY, null);
  if (saved && PERIODS.some(([k]) => k === saved.key)) return { key: saved.key, from: String(saved.from ?? ""), to: String(saved.to ?? "") };
  // First time: the period chosen in the settings («كشف الحسابات يفتح على»).
  const p = getAccountsPrefs().period;
  return { key: p === "year" ? "year" : p === "all" ? "all" : p === "30" ? "custom" : "month", from: p === "30" ? minus(todayYmd(), 29) : "", to: p === "30" ? todayYmd() : "" };
}
/** The settings' default period («الفترة الافتراضية»): saved there, it becomes the reports' period. */
export function setDefaultPeriod(r: "month" | "30" | "year" | "all") {
  const now = todayYmd();
  writeLS(KEY, r === "30" ? { key: "custom", from: minus(now, 29), to: now } : { key: r, from: "", to: "" });
  try { window.dispatchEvent(new Event(EVENT)); } catch { /* none */ }
}
export function usePeriod(): [Period, (p: Period) => void, { from: string; to: string }] {
  const [p, setP] = useState<Period>(initial);
  useEffect(() => {
    const on = () => setP(initial());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const set = (v: Period) => { writeLS(KEY, v); setP(v); window.dispatchEvent(new Event(EVENT)); };
  return [p, set, periodRange(p)];
}
export function periodLabel(p: Period): string {
  const r = periodRange(p);
  return p.key === "all" ? "كل الفترات" : `${PERIODS.find(([k]) => k === p.key)?.[1]} (${r.from || "البداية"} ← ${r.to || "اليوم"})`;
}

export function PeriodBar({ p, set }: { p: Period; set: (p: Period) => void }) {
  const r = periodRange(p);
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="period-bar" role="group" aria-label="الفترة">
      {PERIODS.map(([k, l]) => (
        <button key={k} type="button" onClick={() => set(k === "custom" ? { key: k, from: r.from || `${todayYmd().slice(0, 8)}01`, to: r.to || todayYmd() } : { key: k, from: "", to: "" })} data-testid={`period-${k}`} aria-pressed={p.key === k}
          className={`rounded-lg px-3 py-1.5 text-sm ${p.key === k ? "bg-brand font-semibold text-white" : "border border-line bg-surface hover:bg-canvas"}`}>{l}</button>
      ))}
      {p.key === "custom" && <>
        <input type="date" value={p.from} onChange={(e) => set({ ...p, from: e.target.value })} aria-label="من تاريخ" className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" />
        <input type="date" value={p.to} onChange={(e) => set({ ...p, to: e.target.value })} aria-label="إلى تاريخ" className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" />
      </>}
    </div>
  );
}

/** «بسيط / متقدم»: the simple view shows the main figures; the advanced one adds the rest. */
const MODE = "accounts.mode.v1";
const MODE_EVENT = "accounts-mode";
export function useAdvanced(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => readLS<string>(MODE, "simple") === "advanced");
  useEffect(() => {
    const on = () => setV(readLS<string>(MODE, "simple") === "advanced");
    window.addEventListener(MODE_EVENT, on);
    return () => window.removeEventListener(MODE_EVENT, on);
  }, []);
  return [v, (x) => { writeLS(MODE, x ? "advanced" : "simple"); setV(x); window.dispatchEvent(new Event(MODE_EVENT)); }];
}
export function ModeSwitch({ advanced, set }: { advanced: boolean; set: (v: boolean) => void }) {
  return (
    <div className="flex overflow-hidden rounded-lg border border-line text-sm" role="group" aria-label="طريقة العرض">
      {([[false, "بسيط"], [true, "متقدم"]] as const).map(([v, l]) => (
        <button key={l} type="button" onClick={() => set(v)} aria-pressed={advanced === v} data-testid={`mode-${v ? "advanced" : "simple"}`} className={`px-3 py-1.5 ${advanced === v ? "bg-brand font-semibold text-white" : "bg-surface hover:bg-canvas"}`}>{l}</button>
      ))}
    </div>
  );
}

/** A small (؟) that explains how a figure is worked out (hover, or tap on a phone). */
export function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex align-middle">
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }} onBlur={() => setOpen(false)} title={text} aria-label={`شرح: ${text}`} data-testid="hint" className="text-muted hover:text-brand-dark">
        <HelpCircle className="size-3.5" />
      </button>
      {open && <span role="tooltip" className="absolute top-5 z-20 w-56 rounded-lg border border-line bg-surface p-2 text-[11px] font-normal leading-relaxed text-ink shadow-lg" style={{ insetInlineStart: 0 }}>{text}</span>}
    </span>
  );
}
/** What each figure means — shared by the board and the reports. */
export const HINTS = {
  net: "صافي المبيعات = الإجمالي − الخصومات (والمجاني ضمنها) − المرتجعات.",
  profit: "الربح = صافي المبيعات − كلفة المنتجات المباعة (والمجاني بكلفته).",
  cost: "الكلفة = كلفة المنتجات عند البيع (معدّل سعر الشراء، أو سعر الدفعة إن فُعّل).",
  invoices: "عدد الفواتير المحفوظة في الفترة (الملغاة لا تُحسب).",
  kits: "عدد القطع المبيوعة والمجانية بعد طرح المرتجعات.",
  debts: "الديون = الفواتير الآجلة + الأرصدة السابقة − الدفعات − المرتجعات من الرصيد.",
  overdue: "المتأخر = ما تجاوز تاريخ استحقاقه ولم يُسدَّد.",
  collected: "صافي المقبوض = الفواتير النقدية + سندات القبض − المرتجع نقداً.",
  stock: "قيمة المخزن = الكمية × الكلفة لكل منتج فعّال.",
  margin: "الهامش = الربح ÷ الصافي × 100.",
} as const;

/** Save sheets as an Excel file. */
export function downloadXlsx(name: string, sheets: { name: string; rows: Cell[][] }[]) {
  const blob = new Blob([xlsx(sheets) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const el = document.createElement("a");
  el.href = url; el.download = `${name}.xlsx`;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
