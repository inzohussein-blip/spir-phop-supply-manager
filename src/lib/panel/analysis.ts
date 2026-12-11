import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";
import { labAccounts } from "./finance";
import { getPanelPrefs } from "./prefs";
import { today } from "@/lib/utils";

/**
 * The admin panel's deeper reports (the sales station's «التقارير المتقدمة»): profit per item, per
 * lab and per device, this period against the one before, the best sellers, the age of what labs
 * owe, and the reps' sales and commission. Returns in the period are taken off.
 */
export interface Row { key: string; label: string; sub?: string; qty: number; net: number; cost: number; profit: number; margin: number }
export interface RepRow { rep: string; sales: number; net: number; profit: number; rate: number; commission: number }
export interface Aging { label: string; amount: number; count: number }
export interface Analysis {
  from: string; to: string;
  items: Row[]; labs: Row[]; devices: Row[];
  compare: { label: string; now: number; before: number }[];
  top: Row[]; aging: Aging[]; reps: RepRow[]; base: "net" | "profit";
}

const shift = (d: string, days: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };
const span = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;
const row = (key: string, label: string, qty: number, net: number, cost: number, sub?: string): Row => ({ key, label, sub, qty, net, cost, profit: net - cost, margin: net ? Math.round(((net - cost) / net) * 1000) / 10 : 0 });

async function lines(from: string, to: string) {
  return query<{ sale_id: string; item_id: string | null; item_name: string; device_name: string | null; lab_key: string; lab_name: string; rep: string | null; qty: number; net: number; cost: number }>(
    `select s.id as sale_id, si.item_id::text, si.item_name, si.device_name, coalesce(s.lab_id::text, s.lab_name) as lab_key, s.lab_name, s.rep,
            si.qty, si.line_total::float as net, (si.qty * si.unit_cost)::float as cost
       from sale_items si join sales s on s.id = si.sale_id
      where s.status = 'done' and ($1 = '' or s.sale_date >= $1::date) and ($2 = '' or s.sale_date <= $2::date)`, [from, to]);
}
async function returns(from: string, to: string) {
  return query<{ item_id: string | null; item_name: string; lab_key: string; rep: string | null; device_name: string | null; qty: number; amount: number; cost: number }>(
    `select ri.item_id::text, ri.item_name, coalesce(s.lab_id::text, s.lab_name) as lab_key, s.rep,
            (select si.device_name from sale_items si where si.id = ri.sale_item_id) as device_name,
            ri.qty, ri.amount::float, (ri.qty * ri.unit_cost)::float as cost
       from return_items ri join sale_returns r on r.id = ri.return_id join sales s on s.id = r.sale_id
      where s.status = 'done' and ($1 = '' or r.return_date >= $1::date) and ($2 = '' or r.return_date <= $2::date)`, [from, to]);
}

function group<T>(xs: T[], key: (x: T) => string, label: (x: T) => string, qty: (x: T) => number, net: (x: T) => number, cost: (x: T) => number, sub?: (x: T) => string | undefined) {
  const m = new Map<string, Row>();
  for (const x of xs) {
    const k = key(x);
    const r = m.get(k) ?? row(k, label(x), 0, 0, 0, sub?.(x));
    r.qty += qty(x); r.net += net(x); r.cost += cost(x);
    m.set(k, r);
  }
  return m;
}
const finish = (m: Map<string, Row>) => [...m.values()].map((r) => row(r.key, r.label, r.qty, r.net, r.cost, r.sub)).sort((a, b) => b.profit - a.profit);

export async function analysis(from: string, to: string): Promise<Analysis> {
  await ensurePanel();
  const prefs = await getPanelPrefs();
  const [ls, rs] = await Promise.all([lines(from, to), returns(from, to)]);
  const all = [
    ...ls.map((l) => ({ ...l, sign: 1 })),
    ...rs.map((r) => ({ sale_id: "", item_id: r.item_id, item_name: r.item_name, device_name: r.device_name, lab_key: r.lab_key, lab_name: "", rep: r.rep, qty: -r.qty, net: -r.amount, cost: -r.cost, sign: -1 })),
  ];
  const labName = new Map(ls.map((l) => [l.lab_key, l.lab_name]));
  const items = finish(group(all, (x) => x.item_id ?? x.item_name, (x) => x.item_name, (x) => x.qty, (x) => x.net, (x) => x.cost, (x) => x.device_name ?? undefined));
  const labs = finish(group(all, (x) => x.lab_key, (x) => labName.get(x.lab_key) ?? x.lab_name, (x) => x.qty, (x) => x.net, (x) => x.cost));
  const devices = finish(group(all, (x) => x.device_name ?? "—", (x) => x.device_name ?? "بدون جهاز", (x) => x.qty, (x) => x.net, (x) => x.cost));
  const top = [...items].sort((a, b) => b.qty - a.qty).slice(0, 10);

  // The period before, of the same length (this month so far when no dates are given).
  const t = today();
  const a = from || `${t.slice(0, 8)}01`, b = to || t;
  const days = span(a, b);
  const [pl, pr] = await Promise.all([lines(shift(a, -days), shift(a, -1)), returns(shift(a, -days), shift(a, -1))]);
  const [nl, nr] = from || to ? [ls, rs] : await Promise.all([lines(a, b), returns(a, b)]);
  const tot = (l: typeof ls, r: typeof rs) => {
    const net = l.reduce((s, x) => s + x.net, 0) - r.reduce((s, x) => s + x.amount, 0);
    const cost = l.reduce((s, x) => s + x.cost, 0) - r.reduce((s, x) => s + x.cost, 0);
    return { net, profit: net - cost, sales: new Set(l.map((x) => x.sale_id)).size, qty: l.reduce((s, x) => s + x.qty, 0) - r.reduce((s, x) => s + x.qty, 0) };
  };
  const now = tot(nl, nr), before = tot(pl, pr);
  const compare = [
    { label: "صافي المبيعات", now: now.net, before: before.net },
    { label: "صافي الأرباح", now: now.profit, before: before.profit },
    { label: "عدد الفواتير", now: now.sales, before: before.sales },
    { label: "الكتات", now: now.qty, before: before.qty },
  ];

  // What labs owe, by how long it has been due (credit invoices with something left).
  const accts = await labAccounts();
  const buckets: [string, number, number][] = [["غير مستحقة بعد", -Infinity, 0], ["1–30 يوماً", 1, 30], ["31–60 يوماً", 31, 60], ["61–90 يوماً", 61, 90], ["أكثر من 90 يوماً", 91, Infinity]];
  const open = accts.flatMap((x) => x.credits.filter((c) => c.remaining > 0));
  const aging = buckets.map(([label, lo, hi]) => {
    const inB = open.filter((c) => { const d = c.late ? c.days_late : 0; return d >= lo && d <= hi && (lo > 0 ? c.late : !c.late); });
    return { label, amount: inB.reduce((s, c) => s + c.remaining, 0), count: inB.length };
  });

  // Reps: their sales (returns off) and commission on the net or the profit (Settings).
  const repMap = new Map<string, RepRow>();
  for (const x of all) {
    if (!x.rep) continue;
    const r = repMap.get(x.rep) ?? { rep: x.rep, sales: 0, net: 0, profit: 0, rate: prefs.repRates[x.rep] ?? 0, commission: 0 };
    r.net += x.net; r.profit += x.net - x.cost;
    repMap.set(x.rep, r);
  }
  for (const l of ls) if (l.rep) repMap.get(l.rep)!.sales = new Set(ls.filter((y) => y.rep === l.rep).map((y) => y.sale_id)).size;
  const reps = [...repMap.values()].map((r) => ({ ...r, commission: Math.round(((prefs.commissionBase === "profit" ? r.profit : r.net) * r.rate) / 100) })).sort((x, y) => y.net - x.net);

  return { from, to, items, labs, devices, compare, top, aging, reps, base: prefs.commissionBase };
}
