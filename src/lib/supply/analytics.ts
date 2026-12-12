"use client";

/**
 * What the day's dashboard, the reorder page and the deeper reports show — all computed from the
 * sales station's records on this device (invoices, returns, payments, stock movements, batches).
 */

import { getItems, getLabs, getMoves, getReturns, getSales, getLots, getDevices, lotBalances, lowStock, lastCountDate, saleRef, type Sale, type SaleReturn } from "./store";
import { collectedOn, labAccounts, overdueInvoices, saleDues } from "./finance";
import { getQuotes, quoteState } from "./quotes";
import { getPrefs } from "./prefs";
import { getPurchases, getSuppliers } from "@/lib/purchasing/store";
import { todayYmd, ymd } from "@/lib/local/util";
import { getReps, getRepsSettings, repFigures } from "@/lib/reps/store";

const DAY = 86_400_000;
const day = (d: string) => new Date(`${d}T00:00:00`).getTime();
export const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / DAY);
const plusDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return ymd(x); };

const done = () => getSales().filter((s) => s.status === "done");
const inRange = (d: string, from: string, to: string) => (!from || d >= from) && (!to || d <= to);

// ── Expiry ───────────────────────────────────────────────────────────────────
export interface ExpiryRow { item_id: string; item: string; lot: string | null; expiry: string; qty: number; days: number }
/** Batches (and items without batches) with stock expiring within `days` (expired included). */
export function expiringSoon(days: number, today = todayYmd()): ExpiryRow[] {
  const bal = lotBalances();
  const items = new Map(getItems().filter((i) => i.is_active).map((i) => [i.id, i]));
  const rows: ExpiryRow[] = [];
  const withLots = new Set<string>();
  for (const l of getLots()) {
    const it = items.get(l.item_id);
    const q = bal.get(l.id) ?? 0;
    if (!it || q <= 0 || !l.expiry) continue;
    withLots.add(it.id);
    const d = daysBetween(today, l.expiry);
    if (d <= days) rows.push({ item_id: it.id, item: it.name, lot: l.lot, expiry: l.expiry, qty: q, days: d });
  }
  for (const it of items.values()) {
    if (withLots.has(it.id) || !it.expiry || it.quantity <= 0) continue;
    const d = daysBetween(today, it.expiry);
    if (d <= days) rows.push({ item_id: it.id, item: it.name, lot: null, expiry: it.expiry, qty: it.quantity, days: d });
  }
  return rows.sort((a, b) => a.days - b.days);
}

// ── Reorder ──────────────────────────────────────────────────────────────────
export interface ReorderRow { item_id: string; name: string; device: string | null; qty: number; min: number; perDay: number; suggested: number; cost: number; unit: string; supplierId: string | null; supplierName: string | null }
/** Items to order: at or below their minimum, or not enough to cover `coverDays` of sales. */
export function reorderSuggestions(coverDays = getPrefs().reorderCoverDays, today = todayYmd()): ReorderRow[] {
  const since = day(today) - 90 * DAY;
  const used = new Map<string, number>();
  for (const m of getMoves()) {
    if (m.at < since) continue;
    if (m.kind === "sale" || m.kind === "free") used.set(m.itemId, (used.get(m.itemId) ?? 0) - m.qty);
    if (m.kind === "return" && m.returnId) used.set(m.itemId, (used.get(m.itemId) ?? 0) - m.qty);
  }
  // The supplier each item was last bought from.
  const supplierOf = new Map<string, { id: string | null; name: string | null }>();
  for (const p of [...getPurchases()].sort((a, b) => a.date.localeCompare(b.date))) for (const it of p.items) if (it.itemId) supplierOf.set(it.itemId, { id: p.supplierId ?? null, name: p.supplierName ?? null });
  const devices = new Map(getDevices().map((d) => [d.id, d.name]));
  return getItems().filter((i) => i.is_active).map((i) => {
    const perDay = Math.max(0, (used.get(i.id) ?? 0) / 90);
    const min = i.min_qty ?? 3;
    const target = Math.ceil(perDay * coverDays) + min;
    const suggested = Math.max(0, target - Math.max(0, i.quantity));
    const s = supplierOf.get(i.id);
    return { item_id: i.id, name: i.name, device: devices.get(i.deviceId ?? "") ?? null, qty: i.quantity, min, perDay, suggested, cost: i.cost, unit: i.unit, supplierId: s?.id ?? null, supplierName: s?.name ?? null };
  }).filter((r) => r.suggested > 0 && (r.qty <= r.min || r.qty < r.perDay * coverDays))
    .sort((a, b) => a.qty - a.min - (b.qty - b.min) || b.perDay - a.perDay);
}
export { getSuppliers };

// ── The day's dashboard ──────────────────────────────────────────────────────
export function dashData(today = todayYmd()) {
  const p = getPrefs();
  const sales = done();
  const rets = getReturns();
  const todays = sales.filter((s) => s.sale_date === today);
  const todayRet = rets.filter((r) => r.date === today);
  const month = today.slice(0, 7);
  const monthLines = sales.filter((s) => s.sale_date.startsWith(month)).flatMap((s) => s.lines);
  const top = new Map<string, { name: string; qty: number; net: number }>();
  for (const l of monthLines) { const t = top.get(l.item_id) ?? { name: l.item_name, qty: 0, net: 0 }; t.qty += l.qty; t.net += l.line_total; top.set(l.item_id, t); }
  const accounts = labAccounts(today);
  const last = lastCountDate();
  return {
    today: {
      count: todays.length,
      net: todays.reduce((a, s) => a + s.net_total, 0) - todayRet.reduce((a, r) => a + r.total, 0),
      profit: todays.reduce((a, s) => a + s.net_total - s.cost_total, 0) - todayRet.reduce((a, r) => a + r.total - r.cost_total, 0),
      credit: todays.filter((s) => s.pay === "credit").reduce((a, s) => a + s.net_total, 0),
      kits: todays.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.qty, 0), 0) - todayRet.reduce((a, r) => a + r.lines.reduce((b, l) => b + l.qty, 0), 0),
    },
    collections: collectedOn(today),
    debts: {
      total: accounts.reduce((a, x) => a + Math.max(0, x.balance), 0),
      overdue: accounts.reduce((a, x) => a + x.overdue, 0),
      labs: accounts.filter((x) => x.balance > 0).length,
      late: overdueInvoices(today).slice(0, 6),
      overLimit: accounts.filter((x) => x.overLimit),
    },
    lowStock: getItems().filter(lowStock).sort((a, b) => a.quantity - b.quantity).slice(0, 8),
    expiry: expiringSoon(p.expiryWarnDays, today).slice(0, 8),
    quotes: getQuotes().filter((q) => quoteState(q, today) === "open").sort((a, b) => a.valid_until.localeCompare(b.valid_until)).slice(0, 6),
    stocktake: { last, due: p.stocktake && p.stocktakeEveryDays > 0 && (!last || daysBetween(last, today) >= p.stocktakeEveryDays), days: last ? daysBetween(last, today) : null },
    topItems: [...top.values()].sort((a, b) => b.qty - a.qty).slice(0, 6),
    recent: [...sales].sort((a, b) => b.created_at - a.created_at).slice(0, 6),
  };
}
export type DashData = ReturnType<typeof dashData>;

/**
 * «تنبيهات ذكية» on the general board, read from the sales: a lab that has stopped buying (well past
 * its usual gap), an item sold under its cost again and again lately, and a lab close to its limit.
 */
export function smartAlerts(today = todayYmd()) {
  const sales = done();
  // Labs that bought regularly and have now gone quiet.
  const stopped: { lab_id: string; lab_name: string; days: number; every: number }[] = [];
  const byLab = new Map<string, Sale[]>();
  for (const s of sales) (byLab.get(s.lab_id) ?? byLab.set(s.lab_id, []).get(s.lab_id)!).push(s);
  const active = new Set(getLabs().filter((l) => l.is_active).map((l) => l.id));
  for (const [labId, list] of byLab) {
    if (!active.has(labId)) continue;
    const dates = [...new Set(list.map((s) => s.sale_date))].sort();
    if (dates.length < 3) continue;
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
    const every = Math.max(1, Math.round(gaps.reduce((a, g) => a + g, 0) / gaps.length));
    const days = daysBetween(dates[dates.length - 1], today);
    if (days >= 21 && days > Math.max(every * 2, every + 14)) stopped.push({ lab_id: labId, lab_name: list[list.length - 1].lab_name, days, every });
  }
  // Items sold under their cost three times or more in the last 30 days.
  const since = plusDays(today, -30);
  const under = new Map<string, { item_id: string; name: string; n: number }>();
  for (const s of sales) {
    if (s.sale_date < since) continue;
    for (const l of s.lines) {
      if (l.is_free || l.qty <= 0 || !(l.unit_cost > 0) || l.line_total / l.qty >= l.unit_cost) continue;
      const u = under.get(l.item_id) ?? { item_id: l.item_id, name: l.item_name, n: 0 };
      u.n++; under.set(l.item_id, u);
    }
  }
  // Labs at 90% of their limit or more (over it is already its own alert).
  const nearLimit = labAccounts(today).filter((a) => a.lab.credit_limit && !a.overLimit && a.balance >= a.lab.credit_limit * 0.9)
    .map((a) => ({ lab_id: a.lab.id, lab_name: a.lab.name, balance: a.balance, limit: a.lab.credit_limit! }));
  return {
    stopped: stopped.sort((a, b) => b.days - a.days).slice(0, 8),
    underCost: [...under.values()].filter((u) => u.n >= 3).sort((a, b) => b.n - a.n).slice(0, 8),
    nearLimit,
  };
}

// ── Deeper reports ───────────────────────────────────────────────────────────
export interface ProfitRow { key: string; label: string; sub?: string | null; qty: number; net: number; cost: number; profit: number; margin: number; invoices?: number; extra?: number }
const finish = (r: Omit<ProfitRow, "margin">): ProfitRow => ({ ...r, margin: r.net > 0 ? Math.round((r.profit / r.net) * 1000) / 10 : 0 });

function periodData(from: string, to: string) {
  const sales = done().filter((s) => inRange(s.sale_date, from, to));
  const byId = new Map(done().map((s) => [s.id, s]));
  const rets = getReturns().filter((r) => byId.has(r.sale_id) && inRange(r.date, from, to));
  return { sales, rets, byId };
}
function totalsOf(sales: Sale[], rets: SaleReturn[]) {
  const net = sales.reduce((a, s) => a + s.net_total, 0) - rets.reduce((a, r) => a + r.total, 0);
  const cost = sales.reduce((a, s) => a + s.cost_total, 0) - rets.reduce((a, r) => a + r.cost_total, 0);
  const kits = sales.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.qty, 0), 0) - rets.reduce((a, r) => a + r.lines.reduce((b, l) => b + l.qty, 0), 0);
  return { invoices: sales.length, net, cost, profit: net - cost, kits };
}

export function analysis(from: string, to: string, today = todayYmd()) {
  const { sales, rets, byId } = periodData(from, to);
  const p = getPrefs();
  const items = new Map<string, Omit<ProfitRow, "margin">>();
  const devs = new Map<string, Omit<ProfitRow, "margin">>();
  const add = (m: Map<string, Omit<ProfitRow, "margin">>, key: string, label: string, sub: string | null, qty: number, net: number, cost: number) => {
    const r = m.get(key) ?? { key, label, sub, qty: 0, net: 0, cost: 0, profit: 0 };
    r.qty += qty; r.net += net; r.cost += cost; r.profit = r.net - r.cost; m.set(key, r);
  };
  for (const s of sales) for (const l of s.lines) {
    add(items, l.item_id, l.item_name, l.device_name, l.qty, l.line_total, l.qty * l.unit_cost);
    add(devs, l.device_name ?? "—", l.device_name ?? "بدون قسم", l.device_kind, l.qty, l.line_total, l.qty * l.unit_cost);
  }
  for (const r of rets) for (const l of r.lines) {
    const sl = byId.get(r.sale_id)?.lines[l.line];
    add(items, l.item_id, l.item_name, sl?.device_name ?? null, -l.qty, -l.amount, -l.qty * l.unit_cost);
    add(devs, sl?.device_name ?? "—", sl?.device_name ?? "بدون قسم", sl?.device_kind ?? null, -l.qty, -l.amount, -l.qty * l.unit_cost);
  }
  const labs = new Map<string, Omit<ProfitRow, "margin">>();
  for (const s of sales) {
    const r = labs.get(s.lab_id) ?? { key: s.lab_id, label: s.lab_name, qty: 0, net: 0, cost: 0, profit: 0, invoices: 0 };
    r.qty += s.lines.reduce((a, l) => a + l.qty, 0); r.net += s.net_total; r.cost += s.cost_total; r.invoices = (r.invoices ?? 0) + 1; r.profit = r.net - r.cost;
    labs.set(s.lab_id, r);
  }
  for (const x of rets) {
    const r = labs.get(x.lab_id) ?? { key: x.lab_id, label: x.lab_name, qty: 0, net: 0, cost: 0, profit: 0, invoices: 0 };
    r.qty -= x.lines.reduce((a, l) => a + l.qty, 0); r.net -= x.total; r.cost -= x.cost_total; r.profit = r.net - r.cost;
    labs.set(x.lab_id, r);
  }
  const balances = new Map(labAccounts(today).map((a) => [a.lab.id, a.balance]));

  // Period comparison: this period, the one before it (same length), the same one a year before.
  const f = from || sales.map((s) => s.sale_date).sort()[0] || today, t = to || today;
  const len = Math.max(1, daysBetween(f, t) + 1);
  const prevTo = plusDays(f, -1), prevFrom = plusDays(prevTo, -(len - 1));
  const yearAgo = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
  const cmp = (a: string, b: string) => { const d = periodData(a, b); return { from: a, to: b, ...totalsOf(d.sales, d.rets) }; };
  const compare = { current: cmp(f, t), previous: cmp(prevFrom, prevTo), lastYear: cmp(yearAgo(f), yearAgo(t)) };

  // Debt ageing, by days past the due date (not yet due, 1–30, 31–60, 61–90, over 90).
  const dues = saleDues(today);
  const buckets = [
    { key: "notdue", label: "لم تستحق بعد", amount: 0, count: 0 },
    { key: "30", label: "1 – 30 يوماً", amount: 0, count: 0 },
    { key: "60", label: "31 – 60 يوماً", amount: 0, count: 0 },
    { key: "90", label: "61 – 90 يوماً", amount: 0, count: 0 },
    { key: "90+", label: "أكثر من 90 يوماً", amount: 0, count: 0 },
  ];
  for (const s of done()) {
    const d = dues.get(s.id);
    if (!d || d.remaining <= 0 || s.pay !== "credit") continue;
    const late = s.due_date ? daysBetween(s.due_date, today) : 0;
    const b = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
    buckets[b].amount += d.remaining; buckets[b].count++;
  }
  const opening = getLabs().reduce((a, l) => a + Math.max(0, l.opening_balance ?? 0), 0);

  // Reps and their commission.
  const reps = new Map<string, Omit<ProfitRow, "margin">>();
  for (const s of sales) {
    const k = s.rep || "بدون مندوب";
    const r = reps.get(k) ?? { key: k, label: k, qty: 0, net: 0, cost: 0, profit: 0, invoices: 0 };
    r.qty += s.lines.reduce((a, l) => a + l.qty, 0); r.net += s.net_total; r.cost += s.cost_total; r.invoices = (r.invoices ?? 0) + 1; r.profit = r.net - r.cost;
    reps.set(k, r);
  }
  for (const x of rets) {
    const k = byId.get(x.sale_id)?.rep || "بدون مندوب";
    const r = reps.get(k);
    if (r) { r.net -= x.total; r.cost -= x.cost_total; r.profit = r.net - r.cost; }
  }
  // A rep of «محطة المندوبين والتوصيل»: their commission as that station counts it (its rate, base, returns
  // and — over one calendar month — the target); a name typed only on invoices: the station's rate.
  const repList = getReps();
  const oneMonth = !!from && !!to && from.slice(0, 7) === to.slice(0, 7) && from.endsWith("-01") && plusDays(to, 1).endsWith("-01");
  const repRows = [...reps.values()].map((r) => {
    const known = repList.find((x) => x.name === r.key);
    if (known) { const f = repFigures(known, from, to, oneMonth); return { ...finish(r), rate: f.rate, commission: f.commission }; }
    const rate = p.repRates[r.key] ?? 0;
    const base = p.commissionBase === "profit" ? r.profit : r.net;
    return { ...finish(r), rate, commission: Math.max(0, Math.round((base * rate) / 100)) };
  }).sort((a, b) => b.net - a.net);

  const itemRows = [...items.values()].map(finish);
  return {
    from, to,
    totals: totalsOf(sales, rets),
    items: itemRows.sort((a, b) => b.profit - a.profit),
    labs: [...labs.values()].map((r) => ({ ...finish(r), extra: balances.get(r.key) ?? 0 })).sort((a, b) => b.net - a.net),
    devices: [...devs.values()].map(finish).sort((a, b) => b.net - a.net),
    compare,
    topQty: [...itemRows].sort((a, b) => b.qty - a.qty).slice(0, 10),
    topProfit: [...itemRows].sort((a, b) => b.profit - a.profit).slice(0, 10),
    aging: { buckets, opening, total: buckets.reduce((a, b) => a + b.amount, 0) },
    reps: repRows,
    commissionBase: repList.length ? getRepsSettings().base : p.commissionBase,
  };
}
export type Analysis = ReturnType<typeof analysis>;
export const invoiceLabel = (s: Sale) => `${saleRef(s)} — ${s.lab_name}`;

/** Invoices, kits, net, cost and profit of a period (after returns). */
export function periodTotals(from: string, to: string) {
  const { sales, rets } = periodData(from, to);
  return totalsOf(sales, rets);
}
