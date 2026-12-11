import Link from "next/link";
import { query, queryOne } from "@/lib/db";
import { PageHeader, Button } from "@/components/ui/primitives";
import { StatsBoard, lastMonths, type StatsData } from "@/components/stats/StatsBoard";
import { RANGES, rangeStart, type Range } from "@/lib/supply/ranges";
import { today, cn } from "@/lib/utils";
import { ShoppingCart } from "lucide-react";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await ensurePanel();
  const sp = await searchParams;
  const range: Range = (RANGES.find(([k]) => k === sp.range)?.[0] ?? "month") as Range;
  const now = today();
  const from = rangeStart(range, now);
  // Invoices in the period (cancelled left out); sale_items keep the device as sold.
  const W = `s.status = 'done' and ($1 = '' or s.sale_date >= $1::date)`;
  const p = [from];

  const [totals, labsStat, byDevice, byKind, byLab, trend, low] = await Promise.all([
    queryOne<{ sales: number; net: number; profit: number; discount: number; free: number; kits: number; free_kits: number }>(
      `select count(*)::int as sales, coalesce(sum(net_total),0)::float as net, coalesce(sum(net_total - cost_total),0)::float as profit,
              coalesce(sum(discount_total),0)::float as discount, coalesce(sum(free_value),0)::float as free,
              coalesce((select sum(qty) from sale_items si join sales s on s.id = si.sale_id where ${W}),0)::int as kits,
              coalesce((select sum(qty) from sale_items si join sales s on s.id = si.sale_id where ${W} and si.is_free),0)::int as free_kits
         from sales s where ${W}`,
      p
    ),
    queryOne<{ total: number; active: number; buying: number }>(
      `select count(*)::int as total, count(*) filter (where is_active)::int as active,
              (select count(distinct lab_id)::int from sales s where ${W}) as buying
         from labs`,
      p
    ),
    query<{ label: string; sub: string | null; kits: number; profit: number }>(
      `select coalesce(si.device_name, 'بدون جهاز') as label, max(si.device_kind) as sub, sum(si.qty)::int as kits,
              sum(si.line_total - si.qty * si.unit_cost)::float as profit
         from sale_items si join sales s on s.id = si.sale_id where ${W}
        group by 1 order by kits desc`,
      p
    ),
    query<{ label: string; kits: number; profit: number }>(
      `select coalesce(nullif(si.device_kind, ''), 'غير محدد') as label, sum(si.qty)::int as kits,
              sum(si.line_total - si.qty * si.unit_cost)::float as profit
         from sale_items si join sales s on s.id = si.sale_id where ${W}
        group by 1 order by kits desc`,
      p
    ),
    query<{ id: string; name: string; is_active: boolean; sales: number; kits: number; net: number; last_sale: string | null }>(
      `select l.id, l.name, l.is_active,
              count(s.id)::int as sales,
              coalesce(sum((select sum(qty) from sale_items si where si.sale_id = s.id)),0)::int as kits,
              coalesce(sum(s.net_total),0)::float as net,
              (select max(sale_date) from sales x where x.lab_id = l.id and x.status = 'done') as last_sale
         from labs l left join sales s on s.lab_id = l.id and ${W}
        where l.is_active
        group by l.id order by net desc, l.name limit 10`,
      p
    ),
    query<{ m: string; net: number; profit: number }>(
      `select to_char(date_trunc('month', sale_date), 'YYYY-MM') as m,
              sum(net_total)::float as net, sum(net_total - cost_total)::float as profit
         from sales where status = 'done' and sale_date >= (date_trunc('month', current_date) - interval '11 months')
        group by 1 order by 1`
    ),
    query<{ id: string; name: string; quantity: number; device: string | null }>(
      `select i.id, i.name, i.quantity, d.name as device from items i left join devices d on d.id = i.device_id
        where i.is_active and i.quantity <= coalesce(i.min_qty, 3) order by i.quantity, i.name limit 8`
    ),
  ]);

  // Items given back come off the net and the profit (as in the stations' board and the reports).
  const [rets, retMonths] = await Promise.all([
    queryOne<{ total: number; cost: number }>(
      `select coalesce(sum(r.total),0)::float as total, coalesce(sum(r.cost_total),0)::float as cost
         from sale_returns r join sales s on s.id = r.sale_id where s.status = 'done' and ($1 = '' or r.return_date >= $1::date)`,
      p
    ),
    query<{ m: string; total: number; cost: number }>(
      `select to_char(date_trunc('month', r.return_date), 'YYYY-MM') as m, sum(r.total)::float as total, sum(r.cost_total)::float as cost
         from sale_returns r join sales s on s.id = r.sale_id
        where s.status = 'done' and r.return_date >= (date_trunc('month', current_date) - interval '11 months')
        group by 1`
    ),
  ]);
  const rt = rets?.total ?? 0, rc = rets?.cost ?? 0;
  const rm = new Map(retMonths.map((x) => [x.m, x]));
  const tm = new Map(trend.map((x) => [x.m, { net: x.net - (rm.get(x.m)?.total ?? 0), profit: x.profit - ((rm.get(x.m)?.total ?? 0) - (rm.get(x.m)?.cost ?? 0)) }]));
  const data: StatsData = {
    // Free items come off the discount unless «المواد المجانية في مربع الإجمالي» is on (as on the invoice).
    totals: totals ? { ...totals, net: totals.net - rt, profit: totals.profit - (rt - rc), discount: (await getPanelPrefs()).invoiceFreeTotals ? totals.discount : totals.discount - totals.free } : { sales: 0, net: 0, profit: 0, discount: 0, free: 0, kits: 0, free_kits: 0 },
    labs: labsStat ?? { total: 0, active: 0, buying: 0 },
    byDevice, byKind, byLab, low,
    months: lastMonths(now).map((m) => ({ m, net: tm.get(m)?.net ?? 0, profit: tm.get(m)?.profit ?? 0 })),
  };

  return (
    <div>
      <PageHeader
        title="محطة الإحصائيات"
        subtitle="المختبرات الفعّالة، الكتات المبيوعة لكل جهاز ونوعه، وصافي الأرباح"
        action={<Button href="/pos"><ShoppingCart className="size-4" /> بيع جديد</Button>}
      />

      <div className="mb-5 flex flex-wrap gap-1.5">
        {RANGES.map(([k, label]) => (
          <Link key={k} href={`/?range=${k}`} className={cn("rounded-lg px-3 py-1.5 text-sm", range === k ? "bg-brand font-semibold text-white" : "border border-line hover:bg-surface")}>
            {label}
          </Link>
        ))}
      </div>

      <StatsBoard data={data} posHref={(id) => `/pos?lab=${id}`} inventoryHref="/inventory" />
    </div>
  );
}
