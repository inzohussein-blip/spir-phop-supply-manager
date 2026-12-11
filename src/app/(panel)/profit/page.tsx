import Link from "next/link";
import { TrendingUp, TrendingDown, Scale, Coins } from "lucide-react";
import { PageHeader, Card, StatTile } from "@/components/ui/primitives";
import { PrintButton } from "@/components/PrintButton";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { analysis } from "@/lib/panel/analysis";
import { periodCosts, monthEnd } from "@/lib/panel/cash";
import { money, today, isoDate, CURRENCY, cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
/** An amount for a tile: the number large, the currency small beside it. */
const iqd = (n: number) => <>{money(n)} <span className="text-sm font-normal text-muted">{CURRENCY}</span></>;

/** «الأرباح والخسائر»: sales after returns, less their cost (gross profit), less expenses and the reps'
 *  commission (net profit) — for a month, a year or any period, with the year month by month. */
export default async function ProfitPage(props: { searchParams: Promise<{ p?: string; from?: string; to?: string; y?: string }> }) {
  const sp = await props.searchParams;
  const now = today();
  const year = /^\d{4}$/.test(sp.y ?? "") ? sp.y! : now.slice(0, 4);
  const period = sp.p === "year" || sp.p === "custom" ? sp.p : "month";
  const from = period === "custom" ? isoDate(sp.from, `${now.slice(0, 7)}-01`) : period === "year" ? `${year}-01-01` : `${now.slice(0, 7)}-01`;
  const to = period === "custom" ? isoDate(sp.to, now) : period === "year" ? `${year}-12-31` : monthEnd(now.slice(0, 7));
  await ensurePanel();
  const [a, costs, months] = await Promise.all([
    analysis(from, to),
    periodCosts(from, to),
    query<{ m: string; net: number; cost: number; ret: number; ret_cost: number; exp: number }>(
      `with s as (select to_char(sale_date, 'YYYY-MM') m, sum(net_total) net, sum(cost_total) cost from sales where status = 'done' and sale_date between $1 and $2 group by 1),
            r as (select to_char(return_date, 'YYYY-MM') m, sum(total) ret, sum(cost_total) ret_cost from sale_returns where return_date between $1 and $2 group by 1),
            e as (select to_char(spent_on, 'YYYY-MM') m, sum(amount) exp from expenses where spent_on between $1 and $2 group by 1),
            k as (select m from s union select m from r union select m from e)
       select k.m, coalesce(s.net, 0)::float net, coalesce(s.cost, 0)::float cost, coalesce(r.ret, 0)::float ret, coalesce(r.ret_cost, 0)::float ret_cost, coalesce(e.exp, 0)::float exp
         from k left join s using (m) left join r using (m) left join e using (m) order by k.m`, [`${year}-01-01`, `${year}-12-31`]),
  ]);
  const sales = a.items.reduce((x, r) => x + r.net, 0);
  const cogs = a.items.reduce((x, r) => x + r.cost, 0);
  const gross = sales - cogs;
  const commission = a.reps.reduce((x, r) => x + r.commission, 0);
  const net = gross - costs.expenses - commission;
  const pct = (v: number) => (sales ? `${Math.round((v / sales) * 1000) / 10}%` : "—");
  const tab = (k: string, label: string) => (
    <Link href={`/profit?p=${k}${k === "year" ? `&y=${year}` : ""}`} className={cn("rounded-lg px-3 py-1.5 text-sm", period === k ? "bg-brand font-semibold text-white" : "border border-line hover:bg-canvas")}>{label}</Link>
  );
  return (
    <div data-testid="profit">
      <PageHeader title="الأرباح والخسائر" subtitle="المبيعات بعد المرتجعات − كلفتها = مجمل الربح، ثم − المصروفات − عمولات المندوبين = صافي الربح" action={<div className="no-print"><PrintButton /></div>} />
      <Card className="no-print mb-4">
        <div className="flex flex-wrap items-end gap-2">
          {tab("month", "هذا الشهر")}{tab("year", `سنة ${year}`)}
          <form className="ms-auto flex flex-wrap items-end gap-2">
            <input type="hidden" name="p" value="custom" />
            <label className="text-xs text-muted">من<input type="date" name="from" defaultValue={from} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" /></label>
            <label className="text-xs text-muted">إلى<input type="date" name="to" defaultValue={to} className="mt-1 block rounded-lg border border-line bg-surface px-3 py-1.5 text-sm" /></label>
            <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas">عرض</button>
          </form>
        </div>
      </Card>
      <div className="mb-1 text-sm text-muted">الفترة: <span dir="ltr" className="tabular-nums">{from} → {to}</span></div>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="profit-tiles">
        <StatTile label="المبيعات (بعد المرتجعات)" value={iqd(sales)} tone="brand" icon={<TrendingUp className="size-5" />} />
        <StatTile label="مجمل الربح" value={iqd(gross)} tone={gross < 0 ? "danger" : "neutral"} icon={<Coins className="size-5" />} hint={`الهامش ${pct(gross)}`} />
        <StatTile label="المصروفات والعمولات" value={iqd(costs.expenses + commission)} tone="danger" icon={<TrendingDown className="size-5" />} hint={`مصروفات ${money(costs.expenses)} · عمولات ${money(commission)}`} />
        <StatTile label="صافي الربح" value={<span data-testid="profit-net">{iqd(net)}</span>} tone={net < 0 ? "danger" : "brand"} icon={<Scale className="size-5" />} hint={`${pct(net)} من المبيعات`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <div className="border-b border-line px-5 py-3 font-semibold">قائمة الدخل</div>
          <table className="w-full text-sm" data-testid="profit-statement">
            <tbody>
              {[
                ["صافي المبيعات (بعد الخصم والمرتجعات)", sales, ""],
                ["− كلفة المنتجات المباعة (مع المجاني)", -cogs, "text-muted"],
                ["= مجمل الربح", gross, "font-bold"],
                ...costs.byCat.map((c) => [`− ${c.category}`, -c.amount, "text-muted"] as [string, number, string]),
                ["− عمولات المندوبين", -commission, "text-muted"],
                ["= صافي الربح", net, `font-bold ${net < 0 ? "text-red-600" : "text-brand-dark"}`],
              ].map(([l, v, c], i) => (
                <tr key={i} className="border-b border-line last:border-0"><td className={cn("px-5 py-2", c as string)}>{l}</td><td className={cn("px-5 py-2 text-left tabular-nums", c as string)}>{money(v as number)}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="px-5 py-3 text-[11px] text-muted">المشتريات ({money(costs.purchases)}) لا تُطرح هنا: تدخل الكلفة عند بيع المنتجات. المصروفات من <Link href="/expenses" className="text-brand-dark hover:underline">المصروفات</Link>، والعمولات حسب نسب المندوبين في الإعدادات.</p>
        </Card>
        <Card className="p-0">
          <div className="border-b border-line px-5 py-3 font-semibold">سنة {year} شهراً بشهر</div>
          {months.length === 0 ? <p className="px-5 py-6 text-center text-sm text-muted">لا حركة في هذه السنة.</p> : (
            <table className="w-full text-sm" data-testid="profit-months">
              <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-2 font-medium">الشهر</th><th className="px-2 py-2 font-medium">المبيعات</th><th className="px-2 py-2 font-medium">مجمل الربح</th><th className="px-2 py-2 font-medium">المصروفات</th><th className="px-4 py-2 font-medium">الصافي</th></tr></thead>
              <tbody>
                {months.map((m) => {
                  const s = m.net - m.ret, g = s - (m.cost - m.ret_cost), n = g - m.exp;
                  return (
                    <tr key={m.m} className="border-b border-line last:border-0">
                      <td className="px-4 py-2 tabular-nums" dir="ltr">{m.m}</td>
                      <td className="px-2 py-2 tabular-nums">{money(s)}</td>
                      <td className="px-2 py-2 tabular-nums">{money(g)}</td>
                      <td className="px-2 py-2 tabular-nums">{money(m.exp)}</td>
                      <td className={cn("px-4 py-2 font-semibold tabular-nums", n < 0 && "text-red-600")}>{money(n)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="px-4 py-3 text-[11px] text-muted">الصافي الشهري قبل عمولات المندوبين.</p>
        </Card>
      </div>
    </div>
  );
}
