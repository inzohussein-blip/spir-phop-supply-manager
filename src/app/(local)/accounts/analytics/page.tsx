"use client";

import { useCallback, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Download } from "lucide-react";
import { analyticsData } from "@/lib/supply/control";
import { useLocal } from "@/lib/supply/useLocal";
import { AreaChart, Donut, Heatmap, Sparkline, Avatar, PALETTE } from "@/components/charts/NewCharts";
import { downloadXlsx } from "@/components/accounts/period";
import { money, CURRENCY } from "@/lib/utils";

const card = "rounded-3xl bg-surface p-5 shadow-[var(--shadow-card)]";
const RANGES = [7, 30, 90] as const;
const KPI_LABEL: Record<string, string> = { net: "صافي المبيعات", invoices: "الفواتير", kits: "الكتات", profit: "الربح" };

/**
 * «التحليلات» (the new green look): the period's figures against the one before, the daily sales
 * (7-day average) with the previous period dashed, sales by device, the activity of the last 20
 * weeks and the best labs and reps — with Excel.
 */
export default function AnalyticsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const load = useCallback(() => analyticsData(days), [days]);
  const [a] = useLocal(load);
  if (!a) return null;
  const exportXlsx = () => downloadXlsx(`analytics-${a.from}-${a.to}`, [
    { name: "الملخص", rows: [["من", a.from], ["إلى", a.to], [], ["المؤشر", "القيمة", "التغيّر %"], ...a.kpis.map((k) => [KPI_LABEL[k.key], k.value, k.change ?? ""])] },
    { name: "حسب الجهاز", rows: [["الجهاز", "المبيعات"], ...a.devices.map((d) => [d.label, d.value])] },
    { name: "أعلى المختبرات", rows: [["المختبر", "الفواتير", "الصافي"], ...a.labs.map((l) => [l.name, l.n, l.net])] },
    { name: "أعلى المندوبين", rows: [["المندوب", "الفواتير", "الصافي"], ...a.reps.map((l) => [l.name, l.n, l.net])] },
    { name: "النشاط اليومي", rows: [["اليوم", "الفواتير"], ...a.heat.map((h) => [h.date, h.value])] },
  ]);
  const top = Math.max(1, ...a.labs.map((l) => l.net), ...a.reps.map((l) => l.net));
  return (
    <div data-testid="analytics-page">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">التحليلات</h1>
          <p className="mt-1 text-sm text-muted">كيف تسير المبيعات، وأين تذهب — مقارنة بالفترة السابقة.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-surface p-1 shadow-[var(--shadow-card)]" data-testid="analytics-range">
            {RANGES.map((r) => (
              <button key={r} type="button" onClick={() => setDays(r)} data-testid={`range-${r}`}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${days === r ? "bg-gradient-to-b from-brand to-brand-dark text-white" : "text-muted hover:text-ink"}`}>{r} يوم</button>
            ))}
          </div>
          <button type="button" onClick={exportXlsx} data-testid="analytics-excel" className="inline-flex items-center gap-1.5 rounded-full border border-ink/20 bg-surface px-4 py-2 text-sm font-semibold"><Download className="size-4" /> تصدير Excel</button>
        </div>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {a.kpis.map((k) => {
          const up = (k.change ?? 0) >= 0;
          return (
            <div key={k.key} className={card} data-testid={`analytics-kpi-${k.key}`}>
              <div className="text-sm text-muted">{k.label}</div>
              <div className="mt-1 text-3xl font-extrabold tabular-nums">{k.money ? money(k.value) : k.value.toLocaleString("en-US")}</div>
              <div className="mt-1 flex items-center gap-1 text-[11px] text-muted">
                {k.change != null && <span className={`inline-flex items-center font-semibold ${up ? "text-emerald-700" : "text-red-600"}`}>{up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(k.change)}%</span>}
                <span>عن الـ{days} يوماً السابقة</span>
              </div>
              <div className="mt-2"><Sparkline values={k.spark} /></div>
            </div>
          );
        })}
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-[2fr_1fr]">
        <section className={card} data-testid="analytics-trend">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">المبيعات اليومية</h2>
            <div className="flex items-center gap-3 text-[11px] text-muted"><span className="flex items-center gap-1"><span className="h-0.5 w-4 bg-[var(--ui-a-d,#0e5530)]" /> هذه الفترة</span><span className="flex items-center gap-1"><span className="w-4 border-t border-dashed border-[#8aa095]" /> السابقة</span></div>
          </div>
          <p className="mb-3 text-xs text-muted">صافي المبيعات كل يوم (متوسط 7 أيام) مقابل الفترة السابقة — {CURRENCY}</p>
          <AreaChart series={[{ name: "now", values: a.trend.now }, { name: "before", values: a.trend.before, dashed: true }]} labels={a.trend.labels} />
        </section>
        <section className={card} data-testid="analytics-devices">
          <h2 className="mb-3 text-lg font-bold">المبيعات حسب الجهاز</h2>
          <Donut parts={a.devices.map((d, i) => ({ value: d.value, color: PALETTE[i % PALETTE.length] }))} center={money(a.devicesTotal)} sub={`${CURRENCY} · ${days} يوم`} />
          <ul className="mt-4 flex flex-col gap-2">
            {a.devices.length === 0 && <li className="text-center text-sm text-muted">لا مبيعات في الفترة</li>}
            {a.devices.map((d, i) => (
              <li key={d.label} className="flex items-center gap-2 text-sm"><span className="size-2.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="flex-1 truncate">{d.label}</span><span className="font-semibold tabular-nums">{money(d.value)}</span></li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <section className={card} data-testid="analytics-activity">
          <div className="mb-1 flex items-center justify-between"><h2 className="text-lg font-bold">النشاط</h2>
            <span className="flex items-center gap-1 text-[10px] text-muted">أقل {["var(--color-line)", "var(--ui-a-3, #9be3bd)", "var(--ui-a-2, #3fbf7f)", "var(--ui-a, #14733f)", "var(--ui-a-d, #0e5530)"].map((c) => <span key={c} className="size-3 rounded-[3px]" style={{ background: c }} />)} أكثر</span>
          </div>
          <p className="mb-3 text-xs text-muted">عدد الفواتير كل يوم — آخر 20 أسبوعاً</p>
          <Heatmap days={a.heat} label={(d) => `${d.date}: ${d.value} فاتورة`} />
        </section>
        <section className={card} data-testid="analytics-top">
          <h2 className="mb-3 text-lg font-bold">الأعلى</h2>
          {[["المختبرات", a.labs], ["المندوبون", a.reps]].map(([title, rows]) => (
            <div key={title as string} className="mb-3">
              <div className="mb-1.5 text-[11px] font-semibold text-muted">{title as string}</div>
              {(rows as typeof a.labs).length === 0 && <p className="text-xs text-muted">—</p>}
              {(rows as typeof a.labs).map((r) => (
                <div key={r.name} className="mb-2 flex items-center gap-2.5">
                  <Avatar name={r.name} className="size-8" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-sm"><span className="truncate font-semibold">{r.name}</span><span className="tabular-nums text-muted">{money(r.net)}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-[var(--ui-a-2,#3fbf7f)]" style={{ width: `${Math.round((r.net / top) * 100)}%` }} /></div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
