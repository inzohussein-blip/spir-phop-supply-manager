import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { analysis } from "@/lib/panel/analysis";
import { AnalysisTable as Table } from "@/components/panel/AnalysisTable";
import { AnalysisExcel } from "@/components/panel/AnalysisExcel";
import { isoDate, today, money, cn } from "@/lib/utils";
import { addDays } from "@/lib/panel/cash";

const TABS = [["summary", "الملخص"], ["items", "المواد"], ["labs", "المختبرات"], ["devices", "الأجهزة"], ["debts", "الديون"], ["reps", "المندوبون"], ["all", "الكل"]] as const;
type Tab = (typeof TABS)[number][0];

export const dynamic = "force-dynamic";

/**
 * «التقارير المتقدمة»: profitability, comparison, best sellers, debt aging, reps and commission — with
 * Excel (always every part). One part shows at a time (a tab), with quick periods, as in the accounts station.
 */
export default async function AnalysisPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; tab?: string }> }) {
  const sp = await searchParams;
  const now = today();
  const from = sp.from === undefined ? `${now.slice(0, 8)}01` : isoDate(sp.from);
  const to = sp.to === undefined ? now : isoDate(sp.to);
  const tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? "summary");
  const show = (...ks: Tab[]) => tab === "all" || ks.includes(tab);
  const a = await analysis(from, to);
  const monthStart = `${now.slice(0, 8)}01`, lastEnd = addDays(monthStart, -1);
  const periods: [string, string, string][] = [
    ["هذا الشهر", monthStart, now], ["الشهر الماضي", `${lastEnd.slice(0, 8)}01`, lastEnd],
    ["آخر 90 يوماً", addDays(now, -89), now], ["هذه السنة", `${now.slice(0, 4)}-01-01`, now], ["الكل", "", ""],
  ];
  const q = (v: Record<string, string>) => `/analysis?${new URLSearchParams({ from, to, tab, ...v })}`;
  const pct = (n: number, b: number) => (b ? `${n >= b ? "+" : ""}${Math.round(((n - b) / Math.abs(b)) * 100)}%` : "—");
  return (
    <div>
      <PageHeader title="التقارير المتقدمة" subtitle="ربحية كل مادة ومختبر وجهاز، مقارنة بالفترة السابقة، الأكثر مبيعاً، أعمار الديون، والمندوبون وعمولاتهم — بعد طرح المرتجعات" action={<AnalysisExcel a={a} />} />
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">من<input type="date" name="from" defaultValue={from} className={`mt-1 ${field}`} /></label>
          <label className="text-xs text-muted">إلى<input type="date" name="to" defaultValue={to} className={`mt-1 ${field}`} /></label>
          <input type="hidden" name="tab" value={tab} />
          <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">عرض</button>
          <div className="flex flex-wrap gap-1" data-testid="analysis-periods">
            {periods.map(([label, f, t]) => (
              <Link key={label} href={q({ from: f, to: t })} className={cn("rounded-lg px-3 py-1.5 text-xs", from === f && to === t ? "bg-brand font-semibold text-white" : "border border-line hover:bg-surface")}>{label}</Link>
            ))}
          </div>
        </form>
      </Card>
      <nav className="mb-4 flex flex-wrap gap-1.5" data-testid="analysis-tabs">
        {TABS.map(([k, label]) => (
          <Link key={k} href={q({ tab: k })} data-testid={`atab-${k}`} className={cn("rounded-lg px-3 py-1.5 text-sm", tab === k ? "bg-brand font-semibold text-white" : "border border-line hover:bg-surface")}>{label}</Link>
        ))}
      </nav>
      {show("summary") && <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="analysis-compare">
        {a.compare.map((c) => (
          <Card key={c.label}><div className="text-xs text-muted">{c.label}</div><div className="text-xl font-bold tabular-nums">{money(c.now)}</div><div className={`text-xs ${c.now >= c.before ? "text-emerald-700" : "text-red-600"}`}>{pct(c.now, c.before)} عن الفترة السابقة ({money(c.before)})</div></Card>
        ))}
      </div>}
      <div className="grid gap-4 xl:grid-cols-2">
        {show("items") && <Table title="ربحية كل مادة" rows={a.items} first="المادة" testId="analysis-items" />}
        {show("labs") && <Table title="ربحية كل مختبر" rows={a.labs} first="المختبر" testId="analysis-labs" />}
        {show("devices") && <Table title="حسب الجهاز" rows={a.devices} first="الجهاز" testId="analysis-devices" />}
        {show("summary", "items") && <Table title="الأكثر مبيعاً" rows={a.top} first="المادة" testId="analysis-top" />}
        {show("summary", "debts") && <Card className="data-table p-0">
          <div className="px-4 pt-3 font-semibold">أعمار الديون</div>
          <table className="text-sm" data-testid="analysis-aging">
            <thead><tr><th>المدة</th><th>الفواتير</th><th>المبلغ</th></tr></thead>
            <tbody>{a.aging.map((g) => <tr key={g.label}><td>{g.label}</td><td className="tabular-nums">{g.count}</td><td className="tabular-nums font-semibold">{money(g.amount)}</td></tr>)}</tbody>
          </table>
        </Card>}
        {show("reps") && <Card className="data-table p-0">
          <div className="px-4 pt-3 font-semibold">المندوبون والعمولات <span className="text-xs font-normal text-muted">(على {a.base === "profit" ? "الربح" : "صافي المبيعات"})</span></div>
          <table className="text-sm" data-testid="analysis-reps">
            <thead><tr><th>المندوب</th><th>الفواتير</th><th>الصافي</th><th>الربح</th><th>النسبة</th><th>العمولة</th></tr></thead>
            <tbody>
              {a.reps.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted">لا مبيعات بمندوب — أضف المندوبين من الإعدادات</td></tr>}
              {a.reps.map((r) => <tr key={r.rep} data-rep={r.rep}><td>{r.rep}</td><td className="tabular-nums">{r.sales}</td><td className="tabular-nums">{money(r.net)}</td><td className="tabular-nums">{money(r.profit)}</td><td className="tabular-nums">{r.rate}%</td><td className="tabular-nums font-semibold" data-testid="rep-commission">{money(r.commission)}</td></tr>)}
            </tbody>
          </table>
        </Card>}
      </div>
    </div>
  );
}
