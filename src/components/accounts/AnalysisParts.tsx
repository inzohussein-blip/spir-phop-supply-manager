"use client";

import type { ReactNode } from "react";
import type { analysis, ProfitRow } from "@/lib/supply/analytics";
import { getPrefs, type AnalysisPart } from "@/lib/supply/prefs";
import type { Cell } from "@/lib/xlsx";
import { money, CURRENCY } from "@/lib/utils";

type A = ReturnType<typeof analysis>;
const pct = (v: number) => `${v.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
const change = (a: number, b: number) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : null);

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="mb-5 break-inside-avoid rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] print:shadow-none" data-testid={testId}>
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}
function Table({ rows, first, extra }: { rows: ProfitRow[]; first: string; extra?: { label: string; value: (r: ProfitRow) => string } }) {
  if (!rows.length) return <p className="py-3 text-center text-sm text-muted">لا بيانات في هذه الفترة.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-sm">
        <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">{first}</th><th className="py-2 font-medium">الكمية</th><th className="py-2 font-medium">الصافي</th><th className="py-2 font-medium">الكلفة</th><th className="py-2 font-medium">الربح</th><th className="py-2 font-medium">الهامش</th>{extra && <th className="py-2 font-medium">{extra.label}</th>}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-line last:border-0">
              <td className="py-1.5 pe-3"><div className="font-medium">{r.label}</div>{r.sub && <div className="text-[11px] text-muted">{r.sub}</div>}</td>
              <td className="py-1.5 pe-3 tabular-nums">{r.qty}</td>
              <td className="py-1.5 pe-3 tabular-nums">{money(r.net)}</td>
              <td className="py-1.5 pe-3 tabular-nums text-muted">{money(r.cost)}</td>
              <td className={`py-1.5 pe-3 font-semibold tabular-nums ${r.profit < 0 ? "text-red-600" : ""}`}>{money(r.profit)}</td>
              <td className="py-1.5 pe-3 tabular-nums">{pct(r.margin)}</td>
              {extra && <td className="py-1.5 tabular-nums">{extra.value(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}


/**
 * The deeper report's parts (profit per item / lab / device, period comparison, best sellers, debt
 * ageing, reps and commissions) — shown where the reports' tabs need them. A part switched off in
 * this station's settings («التقارير المتقدمة») stays hidden.
 */
export function AnalysisParts({ a, parts }: { a: A; parts: AnalysisPart[] }) {
  const prefs = getPrefs();
  if (!prefs.analysis) return null;
  const on = (k: AnalysisPart) => parts.includes(k) && prefs.analysisParts[k];
  const c = a.compare;
  return (
    <>
      {on("compare") && (
        <Section title="مقارنة الفترات" testId="analysis-compare">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">الفترة</th><th className="py-2 font-medium">الفواتير</th><th className="py-2 font-medium">الكتات</th><th className="py-2 font-medium">الصافي</th><th className="py-2 font-medium">الربح</th></tr></thead>
              <tbody>
                {([["الفترة الحالية", c.current], ["الفترة السابقة", c.previous], ["الفترة نفسها قبل سنة", c.lastYear]] as const).map(([l, x], i) => (
                  <tr key={l} className="border-b border-line last:border-0">
                    <td className="py-1.5 pe-3"><div className="font-medium">{l}</div><div className="text-[11px] text-muted tabular-nums">{x.from} ← {x.to}</div></td>
                    <td className="py-1.5 pe-3 tabular-nums">{x.invoices}</td>
                    <td className="py-1.5 pe-3 tabular-nums">{x.kits}</td>
                    <td className="py-1.5 pe-3 tabular-nums">{money(x.net)}{i > 0 && change(c.current.net, x.net) != null && <span className={`ms-1 text-[11px] ${c.current.net >= x.net ? "text-emerald-700" : "text-red-600"}`}>({change(c.current.net, x.net)! > 0 ? "+" : ""}{change(c.current.net, x.net)}%)</span>}</td>
                    <td className="py-1.5 tabular-nums">{money(x.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {on("items") && <Section title="ربحية كل مادة" testId="analysis-items"><Table rows={a.items} first="المادة" /></Section>}
      {on("labs") && <Section title="ربحية كل مختبر" testId="analysis-labs"><Table rows={a.labs} first="المختبر" extra={{ label: "الرصيد المستحق", value: (r) => money(r.extra ?? 0) }} /></Section>}
      {on("devices") && <Section title="حسب الجهاز"><Table rows={a.devices} first="الجهاز" /></Section>}
      {on("top") && (
        <Section title="الأكثر مبيعاً">
          <div className="grid gap-4 lg:grid-cols-2">
            {([["بالكمية", a.topQty, (r: ProfitRow) => String(r.qty)], ["بالربح", a.topProfit, (r: ProfitRow) => money(r.profit)]] as const).map(([t, list, val]) => (
              <div key={t}>
                <div className="mb-1 text-xs font-semibold text-muted">{t}</div>
                <ol className="flex flex-col gap-1 text-sm">{list.map((r, i) => <li key={r.key} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span className="truncate">{i + 1}. {r.label}</span><b className="tabular-nums">{val(r)}</b></li>)}</ol>
              </div>
            ))}
          </div>
        </Section>
      )}
      {on("aging") && (
        <Section title="أعمار الديون (حسب أيام التأخر عن الاستحقاق)" testId="analysis-aging">
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {a.aging.buckets.map((b, i) => (
              <div key={b.key} className={`rounded-xl px-3 py-2 ${i === 0 ? "bg-canvas" : i < 3 ? "bg-amber-50" : "bg-red-50"}`}><div className="text-[11px] text-muted">{b.label}</div><div className="font-bold tabular-nums">{money(b.amount)}</div><div className="text-[11px] text-muted">{b.count} فاتورة</div></div>
            ))}
            <div className="rounded-xl bg-canvas px-3 py-2"><div className="text-[11px] text-muted">أرصدة سابقة</div><div className="font-bold tabular-nums">{money(a.aging.opening)}</div></div>
          </div>
        </Section>
      )}
      {on("reps") && (
        <Section title={`المندوبون والعمولات (العمولة على ${a.commissionBase === "profit" ? "الربح" : a.commissionBase === "collected" ? "المحصَّل" : "صافي المبيعات"})`} testId="analysis-reps">
          {!prefs.commissions && <p className="mb-2 text-xs text-muted">العمولات مطفأة من الإعدادات — تظهر المبيعات فقط.</p>}
          {a.reps.length === 0 ? <p className="py-3 text-center text-sm text-muted">لا مبيعات في هذه الفترة.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المندوب</th><th className="py-2 font-medium">الفواتير</th><th className="py-2 font-medium">الصافي</th><th className="py-2 font-medium">الربح</th>{prefs.commissions && <><th className="py-2 font-medium">النسبة</th><th className="py-2 font-medium">العمولة</th></>}</tr></thead>
                <tbody>
                  {a.reps.map((r) => (
                    <tr key={r.key} data-rep={r.label} className="border-b border-line last:border-0">
                      <td className="py-1.5 pe-3 font-medium">{r.label}</td>
                      <td className="py-1.5 pe-3 tabular-nums">{r.invoices}</td>
                      <td className="py-1.5 pe-3 tabular-nums">{money(r.net)}</td>
                      <td className="py-1.5 pe-3 tabular-nums">{money(r.profit)}</td>
                      {prefs.commissions && <><td className="py-1.5 pe-3 tabular-nums">{pct(r.rate)}</td><td className="py-1.5 font-bold tabular-nums" data-testid="rep-commission">{money(r.commission)} {CURRENCY}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </>
  );
}

/** The same parts as Excel sheets. */
export function analysisSheets(a: A, parts: AnalysisPart[]): { name: string; rows: Cell[][] }[] {
  const prefs = getPrefs();
  const on = (k: AnalysisPart) => prefs.analysis && parts.includes(k) && prefs.analysisParts[k];
  const rows = (list: ProfitRow[], first: string, extra?: [string, (r: ProfitRow) => Cell]): Cell[][] => [
    [first, "الكمية", "الصافي", "الكلفة", "الربح", "الهامش %", ...(extra ? [extra[0]] : [])],
    ...list.map((r) => [r.label, r.qty, r.net, r.cost, r.profit, r.margin, ...(extra ? [extra[1](r)] : [])]),
  ];
  return [
    ...(on("items") ? [{ name: "المواد", rows: rows(a.items, "المادة") }] : []),
    ...(on("labs") ? [{ name: "ربحية المختبرات", rows: rows(a.labs, "المختبر", ["الرصيد المستحق", (r) => r.extra ?? 0]) }] : []),
    ...(on("devices") ? [{ name: "الأجهزة", rows: rows(a.devices, "الجهاز") }] : []),
    ...(on("compare") ? [{ name: "المقارنة", rows: [["الفترة", "من", "إلى", "الفواتير", "الكتات", "الصافي", "الربح"], ...([["الحالية", a.compare.current], ["السابقة", a.compare.previous], ["قبل سنة", a.compare.lastYear]] as const).map(([l, c]) => [l, c.from, c.to, c.invoices, c.kits, c.net, c.profit])] as Cell[][] }] : []),
    ...(on("top") ? [{ name: "الأكثر مبيعاً", rows: [["المادة", "الكمية", "الربح"], ...a.topQty.map((r) => [r.label, r.qty, r.profit])] as Cell[][] }] : []),
    ...(on("aging") ? [{ name: "أعمار الديون", rows: [["الفئة", "عدد الفواتير", "المبلغ"], ...a.aging.buckets.map((b) => [b.label, b.count, b.amount]), ["أرصدة سابقة", "", a.aging.opening]] as Cell[][] }] : []),
    ...(on("reps") ? [{ name: "المندوبون", rows: [["المندوب", "الفواتير", "الصافي", "الربح", "النسبة %", "العمولة"], ...a.reps.map((r) => [r.label, r.invoices ?? 0, r.net, r.profit, r.rate, r.commission])] as Cell[][] }] : []),
  ];
}
