"use client";

/**
 * «محطة المندوب»: the company's reps — each one's details, commission rate, labs and sign-in code
 * for the «مندوب» phone window — and, when the company is online (its code and its own database),
 * the orders they send. Kept under "reps.*" on this device (and synced with the company's other
 * computers like every station). The names and rates also go to the sales station's settings, so
 * its point of sale can name the rep of each invoice.
 */

import { readLS, writeLS, newId, todayYmd } from "@/lib/local/util";
import { getPrefs, savePrefs } from "@/lib/supply/prefs";
import { getLabs, getSales, getSettings, itemRows, getLabPrices, getReturns, getPayments, getItems, lowStock, promoFor, addPayment, saleRef } from "@/lib/supply/store";
import { labAccounts, saleDues } from "@/lib/supply/finance";
import { forecastAll } from "@/lib/supply/forecast";
import { getUnits, openTicket, getTickets } from "@/lib/supply/service";
import { getQuotes, saveQuote } from "@/lib/supply/quotes";

export interface Rep {
  id: string;
  name: string;
  phone: string;
  /** Commission (% of the base chosen in the settings). */
  rate: number;
  /** The labs this rep serves (ids from the sales station). */
  labs: string[];
  active: boolean;
  notes: string;
  /** The secret in the rep's sign-in code (only its hash goes online). New secret → the old code stops. */
  secret: string;
  created_at: number;
  /** The month's sales target (net) — progress shown on the rep's phone. */
  target?: number;
  /** The commission rate once the target is reached (0: the same rate). */
  bonusRate?: number;
  /** The weekly visits: labId → the days (0 Saturday … 6 Friday). */
  plan?: Record<string, number[]>;
}
export interface RepsSettings {
  /** The commission on the net sales, the profit, or what was collected. */
  base: "net" | "profit" | "collected";
  quoteValidDays: number;
  /** Items given back come off the rep's sales before the commission. */
  subtractReturns: boolean;
  /** The rep's phone may save where a visit was logged (asked on the phone; off by default). */
  allowLocation: boolean;
  /** A lab that has not bought for this many days needs a visit. */
  dueDays: number;
}
export interface RepOrder {
  id: string; rep_id: string; rep_name: string; lab_id: string | null; lab_name: string;
  lines: { itemId: string; name: string; qty: number; price: number; pct: number; total: number }[];
  notes: string | null; total: number; status: "new" | "accepted" | "done" | "rejected"; ref: string | null; created_at: string;
  /** Why the company refused it (shown on the rep's phone). */
  reason?: string | null;
}

const K = { reps: "reps.list.v1", settings: "reps.settings.v1", orders: "reps.orders.v1", links: "reps.links.v1", published: "reps.published.v1", events: "reps.events.v1" };
// A rep's sign-in code: 12 letters and digits shown as XXXX-XXXX-XXXX, like a company code (no
// 0/O or 1/I/L). It is also the rep's secret: the company's database keeps only its hash.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const secret = () => { const b = new Uint8Array(12); crypto.getRandomValues(b); return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join(""); };
/** A code made before the short ones: still works, shown as the long link code. */
export const isShortCode = (s: string) => /^[2-9A-HJ-NP-Z]{12}$/.test(s);
export const formatCode = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;

export const getReps = () => readLS<Rep[]>(K.reps, []).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "ar"));
export function getRepsSettings(): RepsSettings {
  const s = readLS<Partial<RepsSettings>>(K.settings, {});
  return {
    base: s.base === "profit" || s.base === "collected" ? s.base : getPrefs().commissionBase === "profit" && !s.base ? "profit" : "net",
    quoteValidDays: Math.max(1, Math.min(90, Math.round(Number(s.quoteValidDays) || 7))),
    subtractReturns: s.subtractReturns !== false,
    allowLocation: s.allowLocation === true,
    dueDays: Math.max(7, Math.min(365, Math.round(Number(s.dueDays) || 30))),
  };
}
export function saveRepsSettings(v: Partial<RepsSettings>) {
  const s = { ...getRepsSettings(), ...v };
  writeLS(K.settings, s);
  // The sales station knows «net» and «profit» (its own commission column); «collected» lives here.
  savePrefs({ commissionBase: s.base === "profit" ? "profit" : "net" });
}

/** The sales station's point of sale names the rep of each invoice: keep its list and rates in step. */
function pushToStation(list: Rep[]) {
  const active = list.filter((r) => r.active);
  const prefs = getPrefs();
  const others = prefs.reps.filter((n) => !list.some((r) => r.name === n)); // names added there directly stay
  savePrefs({ reps: [...active.map((r) => r.name), ...others], repRates: { ...prefs.repRates, ...Object.fromEntries(active.map((r) => [r.name, r.rate])) }, commissions: true });
}

export function saveRep(v: Partial<Rep> & { name: string }): { ok: boolean; id?: string; error?: string } {
  const name = v.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "اكتب اسم المندوب" };
  const list = readLS<Rep[]>(K.reps, []);
  if (list.some((r) => r.name === name && r.id !== v.id)) return { ok: false, error: "يوجد مندوب بهذا الاسم" };
  const cur = v.id ? list.find((r) => r.id === v.id) : undefined;
  const rep: Rep = {
    id: cur?.id ?? newId(), name, phone: String(v.phone ?? cur?.phone ?? "").trim().slice(0, 40),
    rate: Math.max(0, Math.min(100, Number(v.rate ?? cur?.rate ?? 0) || 0)),
    labs: Array.isArray(v.labs) ? [...new Set(v.labs)] : cur?.labs ?? [],
    active: v.active ?? cur?.active ?? true, notes: String(v.notes ?? cur?.notes ?? "").slice(0, 300),
    secret: cur?.secret ?? secret(), created_at: cur?.created_at ?? Date.now(),
    target: Math.max(0, Math.round(Number(v.target ?? cur?.target ?? 0) || 0)),
    bonusRate: Math.max(0, Math.min(100, Number(v.bonusRate ?? cur?.bonusRate ?? 0) || 0)),
    plan: cleanPlan(v.plan ?? cur?.plan ?? {}),
  };
  const next = cur ? list.map((r) => (r.id === rep.id ? rep : r)) : [...list, rep];
  writeLS(K.reps, next);
  pushToStation(next);
  return { ok: true, id: rep.id };
}
/** A visit plan kept to real days (0–6) of labs the rep serves. */
function cleanPlan(p: unknown): Record<string, number[]> {
  if (!p || typeof p !== "object") return {};
  return Object.fromEntries(Object.entries(p as Record<string, unknown>).map(([k, v]) => [k, [...new Set((Array.isArray(v) ? v : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()]).filter(([, v]) => (v as number[]).length));
}
/** Set the days a rep visits a lab (empty: not in the plan). */
export function setPlanDays(repId: string, labId: string, days: number[]) {
  const rep = readLS<Rep[]>(K.reps, []).find((r) => r.id === repId);
  if (!rep) return;
  saveRep({ ...rep, plan: { ...(rep.plan ?? {}), [labId]: days } });
}
export function deleteRep(id: string) {
  const next = readLS<Rep[]>(K.reps, []).filter((r) => r.id !== id);
  writeLS(K.reps, next);
  pushToStation(next);
}
/** A new sign-in code for the rep: the old one stops working at the next publish. */
export function renewCode(id: string) {
  writeLS(K.reps, readLS<Rep[]>(K.reps, []).map((r) => (r.id === id ? { ...r, secret: secret() } : r)));
}

/** The code the rep types (or opens as a link) in «مندوب»: the company, the rep and the secret. */
export async function repCode(rep: Rep): Promise<string | null> {
  // Only a computer activated with the company's code (or joined to its local copy) can give a code (it is published there).
  const who = await repIdentity();
  if (!who) return null;
  if (isShortCode(rep.secret)) return formatCode(rep.secret);
  const raw = new TextEncoder().encode(`${who.lid}~${rep.id}~${rep.secret}`);
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ── Commissions (from the sales station's invoices that name the rep) ─────────
export interface RepMonth {
  rep: Rep; sales: number; gross: number; returns: number; net: number; profit: number; collected: number;
  base: number; target: number; progress: number; reached: boolean; rate: number; commission: number;
}
/**
 * Each rep's month from the sales station's invoices that name them: the net after what was given
 * back (Settings), the profit, what was collected (payments on their invoices, and those they took
 * themselves), and the commission on the base chosen — at the bonus rate once the target is reached.
 */
export function commissions(month = todayYmd().slice(0, 7)): RepMonth[] {
  return getReps().map((rep) => repFigures(rep, `${month}-01`, `${month}-31`, true));
}
/**
 * One rep's figures for a period, the same everywhere (this station, «التحليل» in the accounts):
 * net after returns (Settings), profit, collected (their cash invoices, payments on their invoices
 * or taken by them, less cash refunds) and the commission on the base chosen — at the bonus rate
 * once the monthly target is reached (`monthly`: the period is one month).
 */
export function repFigures(rep: Rep, from: string, to: string, monthly = false): RepMonth {
  const s = getRepsSettings();
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to);
  const all = getSales().filter((x) => x.status === "done" && (x.rep ?? "") === rep.name);
  const ids = new Set(all.map((x) => x.id));
  const mine = all.filter((x) => inRange(x.sale_date));
  const back = getReturns().filter((r) => ids.has(r.sale_id) && inRange(r.date));
  const returns = s.subtractReturns ? back.reduce((a, r) => a + r.total, 0) : 0;
  const backCost = s.subtractReturns ? back.reduce((a, r) => a + r.cost_total, 0) : 0;
  const gross = mine.reduce((a, x) => a + x.net_total, 0);
  const net = gross - returns;
  const profit = mine.reduce((a, x) => a + x.net_total - x.cost_total, 0) - (returns - backCost);
  const cash = mine.filter((x) => x.pay !== "credit").reduce((a, x) => a + x.net_total, 0);
  const pays = getPayments().filter((p) => inRange(p.date) && (p.rep === rep.name || (!!p.sale_id && ids.has(p.sale_id)))).reduce((a, p) => a + p.amount, 0);
  const refunds = back.filter((r) => r.refund === "cash").reduce((a, r) => a + r.total, 0);
  const collected = Math.max(0, cash + pays - refunds);
  const base = s.base === "profit" ? profit : s.base === "collected" ? collected : net;
  const target = monthly ? rep.target ?? 0 : 0;
  const reached = target > 0 && net >= target;
  const rate = reached && (rep.bonusRate ?? 0) > 0 ? rep.bonusRate! : rep.rate;
  return { rep, sales: mine.length, gross, returns, net, profit, collected, base, target, progress: target > 0 ? Math.min(100, Math.round((net / target) * 100)) : 0, reached, rate, commission: Math.max(0, Math.round((base * rate) / 100)) };
}

// ── Online: publish to the company's database, receive the orders ────────────
/** The company this computer acts for with the reps: its company code, or — on the company's local copy —
 *  the local network key entered in «محطة المزامنة». */
async function repIdentity(): Promise<{ lid: string } | null> {
  const lic = await (await import("@/lib/license/client")).licenseIdentity().catch(() => null);
  if (lic) return lic;
  return localHubKey() ? { lid: (await import("./hub")).HUB_LID } : null;
}
const localHubKey = () => { try { return localStorage.getItem("lab-hub-key") ?? ""; } catch { return ""; } };
async function call(op: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const proof = await (await import("@/lib/license/client")).licenseProof().catch(() => null);
  const who = proof ?? (localHubKey() ? { hub: localHubKey() } : null);
  if (!who) return { ok: false, error: "no_code" };
  try {
    const r = await fetch("/api/rep-admin", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify({ op, ...who, ...body }) });
    return (await r.json().catch(() => ({ ok: false, error: "unreachable" }))) as Record<string, unknown>;
  } catch { return { ok: false, error: "unreachable" }; }
}
const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`spir-rep:${s}`))), (b) => b.toString(16).padStart(2, "0")).join("");

/** Send the reps, the price list and each rep's labs and month to the company's database. */
export async function publish(): Promise<{ ok: boolean; error?: string }> {
  const reps = getReps();
  const month = todayYmd().slice(0, 7);
  const items = itemRows().filter((i) => i.is_active);
  const rawItems = new Map(getItems().map((i) => [i.id, i]));
  const labIds = new Set(reps.flatMap((r) => r.labs));
  const prices: Record<string, Record<string, { price: number; pct: number }>> = {};
  for (const lp of getLabPrices()) {
    if (!labIds.has(lp.lab_id)) continue;
    const it = items.find((i) => i.id === lp.item_id);
    if (!it) continue;
    (prices[lp.lab_id] ??= {})[lp.item_id] = { price: lp.price ?? it.price, pct: lp.discount_pct ?? it.discount_pct };
  }
  const base = getRepsSettings().base;
  const state = {
    company: getSettings().companyName,
    reps: await Promise.all(reps.map(async (r) => ({ id: r.id, name: r.name, phone: r.phone, rate: r.rate, labs: r.labs, active: r.active, hash: await hash(r.secret), target: r.target ?? 0, bonusRate: r.bonusRate ?? 0, plan: r.plan ?? {} }))),
    // Each item's stock as the rep sees it (enough / low / none) and its promotion, if any.
    items: items.map((i) => {
      const raw = rawItems.get(i.id);
      const pr = raw ? promoFor(raw) : undefined;
      return { id: i.id, name: i.name, device: i.device_name ?? "", price: i.price, pct: i.discount_pct, unit: i.unit, inStock: i.quantity > 0,
        stock: i.quantity <= 0 ? "out" : raw && lowStock(raw) ? "low" : "ok", promo: pr ? { buy: pr.buy, free: pr.free } : null };
    }),
    labs: getLabs().filter((l) => labIds.has(l.id)).map((l) => ({ id: l.id, name: l.name, phone: l.phone ?? "" })),
    prices,
    commissions: Object.fromEntries(commissions(month).map((c) => [c.rep.id, { month, sales: c.sales, net: c.net, returns: c.returns, collected: c.collected, commission: c.commission, base, target: c.target, progress: c.progress, rate: c.rate, reached: c.reached }])),
    info: labInfo(labIds),
    allowLocation: getRepsSettings().allowLocation,
  };
  // The short codes' hashes, so the rep window finds the company and rep from the code alone.
  const codeHash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`spir-rep-code:${s}`))), (b) => b.toString(16).padStart(2, "0")).join("");
  const codes = await Promise.all(reps.filter((r) => r.active && isShortCode(r.secret)).map(async (r) => ({ repId: r.id, hash: await codeHash(r.secret) })));
  const r = await call("publish", { state, codes });
  if (r.ok) writeLS(K.published, { at: Date.now() });
  return { ok: !!r.ok, error: r.ok ? undefined : String(r.error ?? "db") };
}
/**
 * What a rep's phone shows of each of their labs: the account (balance, overdue, open invoices), why
 * it needs a visit (not bought for a while, or expected to order soon), and its installed devices.
 */
export function labInfo(labIds: Set<string>, today = todayYmd()) {
  const dues = saleDues(today);
  const acc = new Map(labAccounts(today).map((a) => [a.lab.id, a]));
  const sales = getSales().filter((x) => x.status === "done");
  const soon = forecastAll(2, today).filter((n) => n.days <= 7);
  const units = getUnits().filter((u) => u.active);
  const dueDays = getRepsSettings().dueDays;
  const days = (d: string) => Math.round((Date.parse(today) - Date.parse(d)) / 86400000);
  return Object.fromEntries([...labIds].map((id) => {
    const mine = sales.filter((x) => x.lab_id === id);
    const last = mine.map((x) => x.sale_date).sort().pop() ?? null;
    const open = mine.map((x) => ({ x, d: dues.get(x.id) })).filter(({ d }) => d && d.remaining > 0)
      .sort((a, b) => a.x.sale_date.localeCompare(b.x.sale_date)).slice(-30)
      .map(({ x, d }) => ({ ref: saleRef(x), date: x.sale_date, total: x.net_total, remaining: d!.remaining, overdue: !!d!.overdue }));
    const why = [
      ...(last && days(last) >= dueDays ? [`لم يشترِ منذ ${days(last)} يوماً`] : !last ? ["لم يشترِ بعد"] : []),
      ...soon.filter((n) => n.lab_id === id).slice(0, 3).map((n) => (n.days <= 0 ? `موعد طلب ${n.item_name} حان` : `يُتوقع أن يطلب ${n.item_name} خلال ${n.days} يوم`)),
    ];
    const a = acc.get(id);
    return [id, {
      balance: Math.round(a?.balance ?? 0), overdue: Math.round(a?.overdue ?? 0), last_sale: last, invoices: open, due: why,
      units: units.filter((u) => u.lab_id === id).map((u) => ({ id: u.id, model: u.model, serial: u.serial })),
    }];
  }));
}

// ── What the reps send besides orders: visits, payments taken, fault tickets ──
export interface RepEvent {
  id: string; rep_id: string; rep_name: string; kind: "visit" | "payment" | "ticket"; lab_id: string | null; lab_name: string;
  data: { done?: boolean; note?: string; loc?: { lat: number; lng: number }; amount?: number; method?: "cash" | "transfer" | "cheque"; unitId?: string; model?: string; problem?: string; urgent?: boolean };
  status: "new" | "confirmed" | "rejected" | "seen"; reason: string | null; ref: string | null; created_at: string;
}
export const cachedEvents = () => readLS<RepEvent[]>(K.events, []);
export async function pullEvents(): Promise<{ ok: boolean; events: RepEvent[]; error?: string }> {
  const r = await call("events");
  if (!r.ok) return { ok: false, events: cachedEvents(), error: String(r.error ?? "db") };
  const events = (r.events as RepEvent[]) ?? [];
  writeLS(K.events, events);
  return { ok: true, events };
}
/** A payment the rep took: confirmed, it becomes a receipt at the sales station (in the rep's name). */
export async function confirmPayment(e: RepEvent): Promise<{ ok: boolean; error?: string; ref?: string }> {
  if (e.kind !== "payment" || !e.lab_id) return { ok: false, error: "bad_request" };
  const r = await addPayment({ lab_id: e.lab_id, amount: Number(e.data.amount) || 0, method: e.data.method, note: [`عن طريق المندوب ${e.rep_name}`, e.data.note].filter(Boolean).join(" — "), rep: e.rep_name });
  if (!r.ok) return { ok: false, error: r.error };
  const ref = getPayments().find((p) => p.id === r.id)?.receipt_ref ?? "";
  const s = await call("event", { id: e.id, status: "confirmed", ref });
  return s.ok ? { ok: true, ref } : { ok: false, error: String(s.error ?? "db") };
}
/** A fault the rep reported: confirmed, it opens a ticket at «الأجهزة والصيانة». */
export async function confirmTicket(e: RepEvent): Promise<{ ok: boolean; error?: string; ref?: string }> {
  if (e.kind !== "ticket" || !e.data.unitId) return { ok: false, error: "bad_request" };
  const r = await openTicket({ unit_id: e.data.unitId, problem: `${e.data.problem ?? ""} (بلاغ المندوب ${e.rep_name})`, urgent: e.data.urgent === true });
  if (!r.ok) return { ok: false, error: r.error };
  const ref = getTickets().find((t) => t.id === r.id)?.ticket_ref ?? "";
  const s = await call("event", { id: e.id, status: "confirmed", ref });
  return s.ok ? { ok: true, ref } : { ok: false, error: String(s.error ?? "db") };
}
export async function rejectEvent(e: RepEvent, reason: string): Promise<boolean> {
  return !!(await call("event", { id: e.id, status: "rejected", reason })).ok;
}
export async function markSeen(e: RepEvent): Promise<boolean> {
  return !!(await call("event", { id: e.id, status: "seen" })).ok;
}

export const lastPublished = () => readLS<{ at?: number }>(K.published, {}).at ?? 0;

export const cachedOrders = () => readLS<RepOrder[]>(K.orders, []);
/** The reps' orders from the company's database (kept here too); an order already turned into an
 *  invoice at the sales station is marked done there. */
export async function pullOrders(): Promise<{ ok: boolean; orders: RepOrder[]; error?: string }> {
  const r = await call("orders");
  if (!r.ok) return { ok: false, orders: cachedOrders(), error: String(r.error ?? "db") };
  const orders = (r.orders as RepOrder[]) ?? [];
  const links = readLS<Record<string, string>>(K.links, {});
  const quotes = getQuotes();
  for (const o of orders) {
    if (o.status !== "accepted") continue;
    const q = quotes.find((x) => x.id === links[o.id]);
    if (q?.status === "converted") {
      // Invoiced: the rep sees the invoice's number.
      const sale = q.sale_id ? getSales().find((x) => x.id === q.sale_id) : undefined;
      const ref = sale ? saleRef(sale) : o.ref;
      o.status = "done"; o.ref = ref; void call("status", { id: o.id, status: "done", ref });
    } else if (q?.status === "cancelled" || (links[o.id] && !q)) {
      // The quotation was cancelled (or deleted) at the sales station: the order does not stay «قيد التجهيز».
      o.status = "rejected"; o.reason = "أُلغي عرض السعر في محطة البيع";
      void call("status", { id: o.id, status: "rejected", reason: o.reason });
    }
  }
  writeLS(K.orders, orders);
  return { ok: true, orders };
}
/** Accept: the order becomes an open quotation at the sales station (to be invoiced there). */
export async function acceptOrder(o: RepOrder): Promise<{ ok: boolean; error?: string; ref?: string }> {
  const lab = getLabs().find((l) => l.id === o.lab_id);
  const r = await saveQuote({
    labId: lab?.id ?? null, labName: o.lab_name, labPhone: lab?.phone, rep: o.rep_name, origin: "rep", validDays: getRepsSettings().quoteValidDays,
    notes: [o.notes, `طلب مندوب — ${o.rep_name}`].filter(Boolean).join(" · "),
    lines: o.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitPrice: l.price, discountPct: l.pct, isFree: false })),
  });
  if (!r.ok || !r.id) return { ok: false, error: r.error ?? "تعذّر إنشاء عرض السعر" };
  const ref = getQuotes().find((q) => q.id === r.id)?.quote_ref ?? "";
  writeLS(K.links, { ...readLS<Record<string, string>>(K.links, {}), [o.id]: r.id });
  const s = await call("status", { id: o.id, status: "accepted", ref });
  return s.ok ? { ok: true, ref } : { ok: false, error: String(s.error ?? "db") };
}
export async function rejectOrder(o: RepOrder, reason = ""): Promise<boolean> {
  return !!(await call("status", { id: o.id, status: "rejected", reason })).ok;
}
