"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { FileBarChart, FileSpreadsheet, Printer, TrendingUp, Building2, Cpu, Wallet, Users, Boxes } from "lucide-react";
import { analysis } from "@/lib/supply/analytics";
import { getPrefs } from "@/lib/supply/prefs";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";
import { PeriodBar, ModeSwitch, usePeriod, useAdvanced, periodLabel, downloadXlsx, HINTS } from "./period";
import { AnalysisParts, analysisSheets } from "./AnalysisParts";
import { ReportView, LabsView, DevicesView, DebtsView, StockView, Figure, type Sheets } from "./views";

export type ReportTab = "sales" | "labs" | "devices" | "debts" | "reps" | "stock";
const TABS: [ReportTab, string, typeof TrendingUp][] = [
  ["sales", "المبيعات والأرباح", TrendingUp], ["labs", "المختبرات", Building2], ["devices", "الأجهزة والمواد", Cpu],
  ["debts", "الديون", Wallet], ["reps", "المندوبون", Users], ["stock", "المخزون والمشتريات", Boxes],
];

/**
 * «التقارير»: one page for what used to be five (كشف الحسابات، التقارير المتقدمة، لوحة الإحصائيات،
 * المختبرات الفعّالة، المشتريات والمخزون) — tabs over one period chosen at the top, a simple view with
 * the main figures and an advanced one with the rest, and one Excel / PDF button for the tab shown.
 */
export function ReportsHub({ tab }: { tab: ReportTab }) {
  const router = useRouter();
  const [period, setPeriod, { from, to }] = usePeriod();
  const [advanced, setAdvanced] = useAdvanced();
  const now = todayYmd();
  const a = useMemo(() => analysis(from, to || now, now), [from, to, now]);
  const prefs = getPrefs();
  const exporter = useRef<() => Sheets>(() => []);
  const setExport = useCallback((fn: () => Sheets) => { exporter.current = fn; }, []);
  const go = (t: ReportTab) => router.replace(`/accounts/reports?tab=${t}`, { scroll: false });

  // The parts of the deeper report each tab shows (the advanced view adds the rest).
  const parts = {
    sales: advanced ? (["compare", "top"] as const) : (["top"] as const),
    labs: advanced ? (["labs"] as const) : ([] as const),
    devices: advanced ? (["devices", "items"] as const) : ([] as const),
    debts: advanced ? (["aging"] as const) : ([] as const),
    reps: ["reps"] as const,
    stock: [] as const,
  }[tab];

  function excel() {
    const own = exporter.current();
    const extra = analysisSheets(a, [...parts]);
    const label = TABS.find(([k]) => k === tab)?.[1] ?? "";
    downloadXlsx(`report-${tab}-${from || "all"}-${to || now}`, [{ name: "الفترة", rows: [["التقرير", label], ["الفترة", periodLabel(period)]] }, ...own, ...extra]);
  }

  const t = a.totals;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><FileBarChart className="size-6" /> التقارير</h1>
          <p className="mt-1 text-sm text-muted">اختر الفترة مرة واحدة فتُطبَّق على كل التبويبات. «بسيط» يعرض الأرقام الأساسية، و«متقدم» يضيف المقارنات والربحية التفصيلية وأعمار الديون.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeSwitch advanced={advanced} set={setAdvanced} />
          <button type="button" onClick={excel} data-testid="tab-excel" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm hover:bg-canvas"><FileSpreadsheet className="size-4" /> Excel</button>
          <button type="button" onClick={() => window.print()} data-testid="tab-pdf" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark"><Printer className="size-4" /> PDF / طباعة</button>
        </div>
      </div>
      {tab !== "stock" && tab !== "debts" && <div className="no-print mb-4"><PeriodBar p={period} set={setPeriod} /></div>}

      <div className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-line text-sm" role="tablist" aria-label="التقارير">
        {TABS.map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`rtab-${k}`} onClick={() => go(k)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 ${tab === k ? "border-brand font-semibold text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}>
            <Icon className="size-4" /> {l}
          </button>
        ))}
      </div>
      <p className="mb-3 hidden text-sm font-semibold print:block">{TABS.find(([k]) => k === tab)?.[1]} — {tab === "stock" || tab === "debts" ? "حتى اليوم" : periodLabel(period)}</p>

      {tab === "sales" && (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" data-testid="sales-figures">
            <Figure label="الفواتير" value={String(t.invoices)} hint={HINTS.invoices} />
            <Figure label="الكتات" value={String(t.kits)} hint={HINTS.kits} href="/accounts/reports?tab=devices" />
            <Figure label="صافي المبيعات" value={money(t.net)} hint={HINTS.net} />
            {advanced && <Figure label="الكلفة" value={money(t.cost)} hint={HINTS.cost} />}
            <Figure label="الربح" value={money(t.profit)} hint={HINTS.profit} tone={t.profit < 0 ? "text-red-600" : "text-brand-dark"} />
          </div>
          <AnalysisParts a={a} parts={[...parts]} />
          <ReportView from={from} to={to} setExport={setExport} />
        </>
      )}
      {tab === "labs" && <><LabsView from={from} to={to} setExport={setExport} /><div className="mt-5"><AnalysisParts a={a} parts={[...parts]} /></div></>}
      {tab === "devices" && <><DevicesView from={from} to={to} setExport={setExport} /><div className="mt-5"><AnalysisParts a={a} parts={[...parts]} /></div></>}
      {tab === "debts" && (prefs.credit ? <><DebtsView setExport={setExport} /><div className="mt-5"><AnalysisParts a={a} parts={[...parts]} /></div></> : <p className="text-sm text-muted">البيع الآجل مطفأ من إعدادات محطة البيع.</p>)}
      {tab === "reps" && <ExportNone setExport={setExport}><AnalysisParts a={a} parts={[...parts]} /></ExportNone>}
      {tab === "stock" && <StockView setExport={setExport} />}
      {tab === "reps" && !prefs.analysis && <p className="text-sm text-muted">التقارير المتقدمة مطفأة — <a href="/accounts/settings#analysis" className="text-brand-dark underline">شغّلها من الإعدادات</a>.</p>}
    </div>
  );
}

/** A tab whose sheets all come from the deeper report (nothing of its own to save). */
function ExportNone({ setExport, children }: { setExport: (fn: () => Sheets) => void; children: React.ReactNode }) {
  useEffect(() => setExport(() => []), [setExport]);
  return <>{children}</>;
}
