import { TrendingUp, TrendingDown, Percent, Users } from "lucide-react";
import { PageHeader, Card, StatTile } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { LineChart } from "@/components/charts/LineChart";
import { BarChart } from "@/components/charts/BarChart";
import { HBarList } from "@/components/charts/HBarList";
import { insights } from "@/lib/panel/insights";
import { money, CURRENCY } from "@/lib/utils";

export const dynamic = "force-dynamic";
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;
const short = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${Math.round(v / 1e3)}K` : String(Math.round(v)));
const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : 0);

/** «التحليلات» (after spir-lab-manager): the last 12 months in charts. */
export default async function InsightsPage() {
  const d = await insights(12);
  const ch = pct(d.cur.net, d.prev.net);
  const labels = (k: "net" | "profit" | "collected" | "purchases") => d.months.map((m) => ({ label: m.m.slice(2).replace("-", "/"), value: Math.max(0, m[k]) }));
  return (
    <div data-testid="insights">
      <PageHeader title="التحليلات" subtitle={`آخر 12 شهراً منذ ${d.from} — المبيعات بعد المرتجعات، والربح، والتحصيل، والمشتريات، وأفضل المختبرات والمواد`} action={<div className="no-print"><PrintButton /></div>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="insights-tiles">
        <StatTile label="مبيعات هذا الشهر" value={iqd(d.cur.net)} icon={ch >= 0 ? <TrendingUp className="size-5" /> : <TrendingDown className="size-5" />} tone={ch >= 0 ? "brand" : "danger"} hint={d.prev.net ? `${ch >= 0 ? "+" : ""}${ch.toFixed(1)}% عن الشهر السابق` : "لا مقارنة بعد"} />
        <StatTile label="مبيعات 12 شهراً" value={<span data-testid="insights-total">{iqd(d.total)}</span>} tone="neutral" />
        <StatTile label="هامش الربح" value={`${d.margin.toFixed(1)}%`} icon={<Percent className="size-5" />} tone="neutral" hint={`ربح ${money(d.profit)}`} />
        <StatTile label="مختبرات جديدة" value={String(d.months.reduce((a, m) => a + m.newLabs, 0))} icon={<Users className="size-5" />} tone="neutral" hint="أول فاتورة خلال الفترة" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><div className="mb-2 font-semibold">المبيعات شهرياً</div><div data-testid="chart-sales"><LineChart id="ins-sales" data={labels("net")} formatValue={short} ariaLabel="المبيعات شهرياً" /></div></Card>
        <Card><div className="mb-2 font-semibold">مجمل الربح شهرياً</div><BarChart data={labels("profit")} formatValue={short} ariaLabel="الربح شهرياً" color="#16a34a" /></Card>
        <Card><div className="mb-2 font-semibold">التحصيل (سندات القبض) شهرياً</div><BarChart data={labels("collected")} formatValue={short} ariaLabel="التحصيل شهرياً" color="#0ea5e9" /></Card>
        <Card><div className="mb-2 font-semibold">المشتريات (الاستلام بالكلفة) شهرياً</div><BarChart data={labels("purchases")} formatValue={short} ariaLabel="المشتريات شهرياً" color="#f59e0b" /></Card>
        <Card><div className="mb-3 font-semibold">أفضل المختبرات</div><div data-testid="insights-labs"><HBarList data={d.labs.map((l) => ({ label: l.label, sub: `${l.n} فاتورة`, value: l.value }))} format={money} /></div></Card>
        <Card><div className="mb-3 font-semibold">أكثر المواد مبيعاً</div><HBarList data={d.items.map((i) => ({ label: i.label, sub: `${i.sub ? i.sub + " · " : ""}${i.qty} كت`, value: i.value }))} format={money} color="#8b5cf6" /></Card>
        <Card><div className="mb-3 font-semibold">حسب الجهاز</div><HBarList data={d.devices} format={money} color="#14b8a6" /></Card>
        <Card><div className="mb-3 font-semibold">حسب المندوب</div><HBarList data={d.reps} format={money} color="#ec4899" empty="لا مبيعات باسم مندوب" /></Card>
        <Card className="lg:col-span-2"><div className="mb-2 font-semibold">أيام الأسبوع</div><BarChart data={d.weekdays.map((w) => ({ label: w.label, value: w.value }))} formatValue={short} ariaLabel="المبيعات حسب أيام الأسبوع" color="#64748b" /></Card>
      </div>
      <Card className="data-table mt-4 p-0">
        <table className="text-sm" data-testid="insights-months">
          <thead><tr><th>الشهر</th><th>الفواتير</th><th>المبيعات</th><th>الربح</th><th>التحصيل</th><th>المشتريات</th></tr></thead>
          <tbody>{[...d.months].reverse().map((m) => <tr key={m.m}><td className="tabular-nums" dir="ltr">{m.m}</td><td className="tabular-nums">{m.invoices}</td><td className="tabular-nums">{money(m.net)}</td><td className="tabular-nums">{money(m.profit)}</td><td className="tabular-nums">{money(m.collected)}</td><td className="tabular-nums">{money(m.purchases)}</td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}
