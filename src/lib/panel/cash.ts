import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";
import { today } from "@/lib/utils";

/**
 * «الصندوق اليومي» and «الأرباح والخسائر» of the admin panel (after spir-lab-manager's cash box):
 *  • money in on a day — cash invoices, and payments from labs (cash, transfer, cheque);
 *  • money out — expenses, and returns paid back in cash;
 *  • the cash expected in the drawer — cash in less cash out — against what was counted at closing.
 */
export const METHOD_LABEL: Record<string, string> = { cash: "نقداً", transfer: "حوالة", cheque: "صك" };
export const EXPENSE_CATEGORIES = ["رواتب", "إيجار", "نقل وتوصيل", "كمارك وتخليص", "كهرباء وخدمات", "صيانة", "تسويق", "أخرى"];

export const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const isMonth = (v?: string) => !!v && /^\d{4}-\d{2}$/.test(v);
export function addDays(d: string, n: number) { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
export function addMonths(m: string, n: number) { const x = new Date(`${m}-01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 7); }
export const monthEnd = (m: string) => addDays(`${addMonths(m, 1)}-01`, -1);

export interface MoneyIn { kind: "sale" | "payment"; ref: string; lab: string; method: string; amount: number; href: string }
export interface MoneyOut { kind: "expense" | "refund" | "supplier"; id: string; title: string; category: string | null; method: string; amount: number; href?: string }
export interface Closing { day: string; expected: number; counted: number; notes: string | null; closed_by_name: string | null }

export async function dayIn(day: string): Promise<MoneyIn[]> {
  await ensurePanel();
  const [sales, pays] = await Promise.all([
    query<{ id: string; sale_no: number; lab_name: string; net_total: number }>(
      `select id, sale_no, lab_name, net_total::float from sales where status = 'done' and pay = 'cash' and sale_date = $1 and net_total > 0 order by sale_no`, [day]),
    query<{ receipt_no: number; lab_name: string; lab_id: string; method: string; amount: number }>(
      `select receipt_no, lab_name, lab_id, method, amount::float from payments where pay_date = $1 order by receipt_no`, [day]),
  ]);
  return [
    ...sales.map((s) => ({ kind: "sale" as const, ref: `#${s.sale_no}`, lab: s.lab_name, method: "cash", amount: Number(s.net_total), href: `/sales/${s.id}` })),
    ...pays.map((p) => ({ kind: "payment" as const, ref: `سند ${p.receipt_no}`, lab: p.lab_name, method: p.method, amount: Number(p.amount), href: `/statement/${p.lab_id}` })),
  ];
}

export async function dayOut(day: string): Promise<MoneyOut[]> {
  await ensurePanel();
  const [exps, refunds, sups] = await Promise.all([
    query<{ id: string; title: string; category: string | null; method: string; amount: number }>(
      `select id, title, category, method, amount::float from expenses where spent_on = $1 order by created_at`, [day]),
    query<{ id: string; return_no: number; lab_name: string; total: number }>(
      `select id, return_no, lab_name, total::float from sale_returns where refund = 'cash' and return_date = $1 and total > 0 order by return_no`, [day]),
    query<{ id: string; payment_no: number; supplier_id: string; name: string; method: string; amount: number }>(
      `select p.id, p.payment_no, p.supplier_id, s.name, p.method, p.amount::float from supplier_payments p join suppliers s on s.id = p.supplier_id where p.pay_date = $1 order by p.payment_no`, [day]),
  ]);
  return [
    ...exps.map((e) => ({ kind: "expense" as const, id: e.id, title: e.title, category: e.category, method: e.method, amount: Number(e.amount) })),
    ...refunds.map((r) => ({ kind: "refund" as const, id: r.id, title: `مرتجع R${r.return_no} — ${r.lab_name}`, category: "مرتجع نقدي", method: "cash", amount: Number(r.total), href: "/returns" })),
    ...sups.map((p) => ({ kind: "supplier" as const, id: p.id, title: `دفعة ${p.payment_no} للمورّد ${p.name}`, category: "دفعة مورّد", method: p.method, amount: Number(p.amount), href: `/suppliers/${p.supplier_id}` })),
  ];
}

export const sum = (xs: { amount: number }[]) => xs.reduce((a, x) => a + x.amount, 0);
export const cashOf = (xs: { amount: number; method: string }[]) => sum(xs.filter((x) => x.method === "cash"));

export async function closingOf(day: string): Promise<Closing | null> {
  await ensurePanel();
  return queryOne<Closing>(
    `select c.day::text, c.expected::float, c.counted::float, c.notes, u.full_name as closed_by_name
       from cash_closings c left join app_users u on u.id = c.closed_by where c.day = $1`, [day]);
}

/** Each day of a month that saw money move or a closing. */
export async function monthDays(month: string) {
  await ensurePanel();
  const a = `${month}-01`, b = monthEnd(month);
  return query<{ day: string; cash_in: number; other_in: number; cash_out: number; other_out: number; expected: number | null; counted: number | null }>(
    `with d as (
       select sale_date as day, net_total as cash_in, 0::numeric as other_in, 0::numeric as cash_out, 0::numeric as other_out from sales where status = 'done' and pay = 'cash' and sale_date between $1 and $2
       union all select pay_date, case when method = 'cash' then amount else 0 end, case when method <> 'cash' then amount else 0 end, 0, 0 from payments where pay_date between $1 and $2
       union all select spent_on, 0, 0, case when method = 'cash' then amount else 0 end, case when method <> 'cash' then amount else 0 end from expenses where spent_on between $1 and $2
       union all select return_date, 0, 0, total, 0 from sale_returns where refund = 'cash' and return_date between $1 and $2
       union all select pay_date, 0, 0, case when method = 'cash' then amount else 0 end, case when method <> 'cash' then amount else 0 end from supplier_payments where pay_date between $1 and $2
     ), t as (
       select day, sum(cash_in) cash_in, sum(other_in) other_in, sum(cash_out) cash_out, sum(other_out) other_out from d group by day
     )
     select coalesce(t.day, c.day)::text as day, coalesce(t.cash_in, 0)::float cash_in, coalesce(t.other_in, 0)::float other_in,
            coalesce(t.cash_out, 0)::float cash_out, coalesce(t.other_out, 0)::float other_out, c.expected::float expected, c.counted::float counted
       from t full join (select * from cash_closings where day between $1 and $2) c on c.day = t.day
      order by 1 desc`, [a, b]);
}

/** Expenses of a period by category, and the stock bought in it (receipts at their cost). */
export async function periodCosts(from: string, to: string) {
  await ensurePanel();
  const [byCat, buys] = await Promise.all([
    query<{ category: string; amount: number; n: number }>(
      `select coalesce(nullif(category, ''), 'أخرى') as category, sum(amount)::float amount, count(*)::int n from expenses where spent_on between $1 and $2 group by 1 order by 2 desc`, [from, to]),
    queryOne<{ amount: number; n: number }>(
      `select coalesce(sum(qty * unit_cost), 0)::float amount, count(*)::int n from stock_receipts where receipt_date between $1 and $2`, [from, to]),
  ]);
  return { byCat, expenses: byCat.reduce((a, c) => a + c.amount, 0), purchases: buys?.amount ?? 0, purchaseCount: buys?.n ?? 0 };
}

/** «تقييم المخزون»: what the stock is worth at cost (and at its list price), by device; items not sold for a while. */
export async function stockValue(slowDays = 90) {
  await ensurePanel();
  const rows = await query<{ id: string; name: string; device: string | null; unit: string; qty: number; cost: number; price: number; last_sold: string | null; next_expiry: string | null }>(
    `select i.id, i.name, d.name as device, i.unit, i.quantity as qty, i.cost::float, i.price::float,
            (select max(s.sale_date)::text from sale_items si join sales s on s.id = si.sale_id where si.item_id = i.id and s.status = 'done') as last_sold,
            (select min(l.expiry)::text from item_lots l where l.item_id = i.id and l.expiry is not null
               and (select coalesce(sum(m.qty), 0) from stock_movements m where m.lot_id = l.id) > 0) as next_expiry
       from items i left join devices d on d.id = i.device_id
      where i.is_active
      order by i.quantity * i.cost desc, i.name`);
  const cutoff = addDays(today(), -slowDays);
  const items = rows.map((r) => ({ ...r, value: Math.max(0, r.qty) * r.cost, sale: Math.max(0, r.qty) * r.price, slow: r.qty > 0 && (!r.last_sold || r.last_sold < cutoff) }));
  const devices = new Map<string, { device: string; qty: number; value: number; sale: number; n: number }>();
  for (const it of items) {
    const k = it.device ?? "بدون جهاز";
    const d = devices.get(k) ?? { device: k, qty: 0, value: 0, sale: 0, n: 0 };
    d.qty += Math.max(0, it.qty); d.value += it.value; d.sale += it.sale; d.n++;
    devices.set(k, d);
  }
  return {
    items,
    devices: [...devices.values()].sort((a, b) => b.value - a.value),
    total: items.reduce((a, i) => a + i.value, 0),
    totalSale: items.reduce((a, i) => a + i.sale, 0),
    slow: items.filter((i) => i.slow),
    slowValue: items.filter((i) => i.slow).reduce((a, i) => a + i.value, 0),
    negative: items.filter((i) => i.qty < 0).length,
  };
}
