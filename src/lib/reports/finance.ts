import "server-only";
import { query, queryOne } from "@/lib/db";
import type { ReportData, ReportRow, ReportTotals } from "@/components/docs/ReportDoc";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";

/** The financial statement for a period and (optionally) one lab. Cancelled invoices are left out. */
export async function financeReport(from: string, to: string, labId: string): Promise<ReportData> {
  const where = `s.status = 'done' and ($1 = '' or s.sale_date >= $1::date) and ($2 = '' or s.sale_date <= $2::date) and ($3 = '' or s.lab_id::text = $3)`;
  const p = [from, to, labId];
  const t = await queryOne<ReportTotals>(
    `select count(*)::int as sales_count,
            coalesce(sum(gross_total), 0)::float as gross, coalesce(sum(discount_total), 0)::float as discount,
            coalesce(sum(free_value), 0)::float as free_value, coalesce(sum(net_total), 0)::float as net,
            coalesce(sum(cost_total), 0)::float as cost, coalesce(sum(net_total - cost_total), 0)::float as profit,
            coalesce((select sum(si.qty) from sale_items si join sales s on s.id = si.sale_id where ${where}), 0)::int as kits,
            coalesce((select sum(si.qty) from sale_items si join sales s on s.id = si.sale_id where ${where} and si.is_free), 0)::int as free_kits
       from sales s where ${where}`,
    p
  );
  const byLab = await query<ReportRow>(
    `select coalesce(s.lab_id::text, s.lab_name) as key, max(s.lab_name) as label, count(*)::int as sales_count,
            sum(s.gross_total)::float as gross, sum(s.discount_total)::float as discount, sum(s.free_value)::float as free_value,
            sum(s.net_total)::float as net, sum(s.net_total - s.cost_total)::float as profit
       from sales s where ${where}
      group by 1 order by net desc`,
    p
  );
  const sales = await query<ReportRow>(
    `select s.id::text as key, '#' || s.sale_no as label, s.sale_date || ' — ' || s.lab_name as sub,
            s.gross_total::float as gross, s.discount_total::float as discount, s.free_value::float as free_value,
            s.net_total::float as net, (s.net_total - s.cost_total)::float as profit
       from sales s where ${where}
      order by s.sale_date, s.sale_no`,
    p
  );
  // Returns in the period (from valid invoices): taken off the net and the profit, per lab and per invoice.
  await ensurePanel();
  const rets = await query<{ sale_id: string; lab_key: string; total: number; cost: number }>(
    `select r.sale_id::text, coalesce(s.lab_id::text, s.lab_name) as lab_key, sum(r.total)::float as total, sum(r.cost_total)::float as cost
       from sale_returns r join sales s on s.id = r.sale_id
      where s.status = 'done' and ($1 = '' or r.return_date >= $1::date) and ($2 = '' or r.return_date <= $2::date) and ($3 = '' or s.lab_id::text = $3)
      group by 1, 2`,
    p
  );
  const take = (row: ReportRow, total: number, cost: number): ReportRow => (total ? { ...row, returns: total, net: row.net - total, profit: row.profit - (total - cost) } : row);
  const sum = (xs: typeof rets) => [xs.reduce((a, r) => a + r.total, 0), xs.reduce((a, r) => a + r.cost, 0)] as const;
  const [rt, rc] = sum(rets);
  // «المواد المجانية في مربع الإجمالي» off (the default): free items add nothing to the sales and
  // take nothing off as a discount — as on the printed invoice (panel sales count them in both).
  const freeOut = !(await getPanelPrefs()).invoiceFreeTotals;
  const out = <R extends { gross: number; discount: number; free_value: number }>(r: R): R => (freeOut ? { ...r, gross: r.gross - r.free_value, discount: r.discount - r.free_value } : r);
  const lab = labId ? await queryOne<{ name: string }>(`select name from labs where id::text = $1`, [labId]) : null;
  return {
    from,
    to,
    labLabel: lab?.name ?? "كل المختبرات",
    freeOut,
    totals: (() => {
      const base = out(t ?? { sales_count: 0, kits: 0, free_kits: 0, gross: 0, discount: 0, free_value: 0, net: 0, cost: 0, profit: 0 });
      return rt ? { ...base, returns: rt, net: base.net - rt, cost: base.cost - rc, profit: base.profit - (rt - rc) } : base;
    })(),
    byLab: byLab.map((r) => take(out(r), ...sum(rets.filter((x) => x.lab_key === r.key)))),
    sales: sales.map((r) => take(out(r), ...sum(rets.filter((x) => x.sale_id === r.key)))),
  };
}
