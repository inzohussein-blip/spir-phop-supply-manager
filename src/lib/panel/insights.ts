import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";
import { addMonths } from "./cash";
import { today } from "@/lib/utils";

/**
 * «التحليلات» (after spir-lab-manager): the last 12 months by month — sales after returns, gross
 * profit, collections, purchases — and the period's labs, items, devices, reps and weekdays.
 */
export async function insights(months = 12) {
  await ensurePanel();
  const now = today().slice(0, 7);
  const first = addMonths(now, -(months - 1));
  const list = Array.from({ length: months }, (_, i) => addMonths(first, i));
  const from = `${first}-01`;
  const [sales, rets, pays, buys, labs, items, devices, reps, week, newLabs] = await Promise.all([
    query<{ m: string; net: number; cost: number; n: number }>(
      `select to_char(sale_date, 'YYYY-MM') m, sum(net_total)::float net, sum(cost_total)::float cost, count(*)::int n from sales where status = 'done' and sale_date >= $1 group by 1`, [from]),
    query<{ m: string; amount: number; cost: number }>(
      `select to_char(r.return_date, 'YYYY-MM') m, sum(r.total)::float amount, sum(r.cost_total)::float cost from sale_returns r join sales s on s.id = r.sale_id where s.status = 'done' and r.return_date >= $1 group by 1`, [from]),
    query<{ m: string; amount: number }>(`select to_char(pay_date, 'YYYY-MM') m, sum(amount)::float amount from payments where pay_date >= $1 group by 1`, [from]),
    query<{ m: string; amount: number }>(`select to_char(receipt_date, 'YYYY-MM') m, sum(qty * unit_cost)::float amount from stock_receipts where receipt_date >= $1 group by 1`, [from]),
    query<{ label: string; value: number; n: number }>(
      `select lab_name label, sum(net_total)::float value, count(*)::int n from sales where status = 'done' and sale_date >= $1 group by 1 order by 2 desc limit 10`, [from]),
    query<{ label: string; sub: string | null; value: number; qty: number }>(
      `select si.item_name label, si.device_name sub, sum(si.line_total)::float value, sum(si.qty)::int qty from sale_items si join sales s on s.id = si.sale_id
        where s.status = 'done' and s.sale_date >= $1 group by 1, 2 order by 3 desc limit 10`, [from]),
    query<{ label: string; value: number }>(
      `select coalesce(si.device_name, 'بلا جهاز') label, sum(si.line_total)::float value from sale_items si join sales s on s.id = si.sale_id
        where s.status = 'done' and s.sale_date >= $1 group by 1 order by 2 desc limit 8`, [from]),
    query<{ label: string; value: number }>(
      `select rep label, sum(net_total)::float value from sales where status = 'done' and sale_date >= $1 and rep is not null and rep <> '' group by 1 order by 2 desc limit 8`, [from]),
    query<{ d: number; value: number; n: number }>(
      `select extract(dow from sale_date)::int d, sum(net_total)::float value, count(*)::int n from sales where status = 'done' and sale_date >= $1 group by 1`, [from]),
    query<{ m: string; n: number }>(
      `select to_char(min_d, 'YYYY-MM') m, count(*)::int n from (select lab_id, min(sale_date) min_d from sales where status = 'done' and lab_id is not null group by 1) x where min_d >= $1 group by 1`, [from]),
  ]);
  const at = <T extends { m: string }>(xs: T[], m: string) => xs.find((x) => x.m === m);
  const byMonth = list.map((m) => {
    const s = at(sales, m), r = at(rets, m);
    const net = (s?.net ?? 0) - (r?.amount ?? 0), cost = (s?.cost ?? 0) - (r?.cost ?? 0);
    return { m, net, profit: net - cost, invoices: s?.n ?? 0, collected: at(pays, m)?.amount ?? 0, purchases: at(buys, m)?.amount ?? 0, newLabs: at(newLabs, m)?.n ?? 0 };
  });
  const DOW = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const weekdays = [6, 0, 1, 2, 3, 4, 5].map((d) => ({ label: DOW[d], value: week.find((w) => w.d === d)?.value ?? 0, n: week.find((w) => w.d === d)?.n ?? 0 }));
  const cur = byMonth[byMonth.length - 1], prev = byMonth[byMonth.length - 2];
  const total = byMonth.reduce((a, x) => a + x.net, 0), profit = byMonth.reduce((a, x) => a + x.profit, 0);
  return { from, months: byMonth, labs, items, devices, reps, weekdays, cur, prev, total, profit, margin: total ? (profit / total) * 100 : 0 };
}
