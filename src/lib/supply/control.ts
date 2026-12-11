"use client";

/**
 * The new green look's own pages (accounts station): «لوحة التحكم», «التحليلات» and «لوحة المهام».
 * Everything is read from this device's station data (sales, returns, labs, items, quotes, the reps'
 * orders, the installed devices); the boards' stages are kept under "station.board.v1".
 */
import { addDays, readLS, todayYmd, writeLS } from "@/lib/local/util";
import { getItems, getSales, getLabs, lowStock } from "@/lib/supply/store";
import { periodTotals } from "@/lib/supply/analytics";
import { dailyNet, monthCompare } from "@/lib/supply/board";
import { labAccounts, overdueInvoices, saleDues } from "@/lib/supply/finance";
import { getQuotes, quoteState, type Quote } from "@/lib/supply/quotes";
import { getTickets, getUnits, serviceAlerts, closeTicket, reopenTicket, type Ticket } from "@/lib/supply/service";
import { cachedOrders, getReps } from "@/lib/reps/store";

const WEEK = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
/** 0 = Saturday … 6 = Friday (the Iraqi week). */
const weekday = (ymd: string) => (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 1) % 7;
const pct = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 1000) / 10 : null);

// ── «لوحة التحكم» ────────────────────────────────────────────────────────────
export function controlData(today = todayYmd()) {
  const m = monthCompare(today);
  const accounts = labAccounts(today);
  const debt = accounts.reduce((a, x) => a + Math.max(0, x.balance), 0);
  const overdue = overdueInvoices(today);
  const low = getItems().filter(lowStock);
  const quotes = getQuotes().filter((q) => quoteState(q, today) === "open");
  const orders = cachedOrders().filter((o) => o.status === "new" || o.status === "accepted");

  // This week, Saturday to Friday: the days to come are hatched, the best day carries its share.
  const start = addDays(today, -weekday(today));
  const days = WEEK.map((label, i) => { const d = addDays(start, i); return { label, date: d, net: d > today ? 0 : periodTotals(d, d).net, future: d > today }; });
  const best = Math.max(0, ...days.map((d) => d.net));
  const weekTotal = days.reduce((a, d) => a + d.net, 0);
  const week = days.map((d) => ({
    label: d.label, date: d.date, net: d.net,
    value: d.future ? 30 : best ? Math.max(14, Math.round((d.net / best) * 100)) : 14,
    tone: (d.future ? "hatch" : d.date === today ? "mid" : d.net && d.net === best ? "dark" : d.net ? "soft" : "hatch") as "dark" | "mid" | "soft" | "hatch",
    note: d.net && d.net === best && weekTotal ? `${Math.round((d.net / weekTotal) * 100)}%` : undefined,
  }));

  // The nearest thing to do: a maintenance visit due, else the oldest overdue invoice.
  const svc = serviceAlerts(14, today);
  const reminder = svc.due[0]
    ? { kind: "service" as const, title: `صيانة ${svc.due[0].unit.model}`, sub: svc.due[0].unit.lab_name, date: svc.due[0].next, href: "/guide/service" }
    : overdue[0]
      ? { kind: "debt" as const, title: `تحصيل ${overdue[0].sale.lab_name}`, sub: `متأخرة ${overdue[0].days} يوم`, date: overdue[0].sale.due_date ?? overdue[0].sale.sale_date, href: `/station/statement/${overdue[0].sale.lab_id}` }
      : null;

  // What comes next: maintenance due and invoices to collect, by date.
  const next = [
    ...svc.due.map((d) => ({ key: `u${d.unit.id}`, title: `${d.unit.model} — صيانة`, sub: d.unit.lab_name, date: d.next, href: "/guide/service" })),
    ...overdue.map((o) => ({ key: `s${o.sale.id}`, title: `تحصيل ${o.sale.lab_name}`, sub: `متبقٍ ${Math.round(o.due.remaining).toLocaleString("en-US")}`, date: o.sale.due_date ?? o.sale.sale_date, href: `/station/statement/${o.sale.lab_id}` })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);

  // The reps, and what each one is on (their latest order).
  const all = cachedOrders();
  const reps = getReps().filter((r) => r.active).slice(0, 5).map((r) => {
    const o = all.filter((x) => x.rep_id === r.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    return { id: r.id, name: r.name, on: o ? `طلب ${o.lab_name}` : "لا طلبات بعد", status: (o?.status === "done" ? "done" : o?.status === "accepted" ? "working" : o ? "pending" : "none") as "done" | "working" | "pending" | "none" };
  });

  // How much of this month's invoices has come in.
  const dues = saleDues(today);
  const month = getSales().filter((s) => s.status === "done" && s.sale_date >= m.from && s.sale_date <= today);
  const billed = month.reduce((a, s) => a + s.net_total, 0);
  const left = month.reduce((a, s) => a + (dues.get(s.id)?.remaining ?? 0), 0);
  const collected = billed ? Math.round(((billed - left) / billed) * 100) : 0;

  const t = periodTotals(today, today);
  return {
    kpis: { net: m.now.net, netChange: m.change.net, debt, overdue: overdue.length, low: low.length, open: quotes.length + orders.length, quotes: quotes.length, orders: orders.length },
    week, weekTotal, reminder, next, reps, collected, billed, left,
    today: { net: t.net, invoices: t.invoices, spark: dailyNet(14, today).map((d) => d.net) },
  };
}
export type ControlData = ReturnType<typeof controlData>;

// ── «التحليلات» ──────────────────────────────────────────────────────────────
export function analyticsData(days: 7 | 30 | 90, today = todayYmd()) {
  const cur = dailyNet(days, today);
  const prev = dailyNet(days, addDays(today, -days));
  const from = cur[0].date, prevFrom = prev[0].date, prevTo = addDays(from, -1);
  const now = periodTotals(from, today), before = periodTotals(prevFrom, prevTo);
  const avg = (xs: number[], i: number) => { const w = xs.slice(Math.max(0, i - 6), i + 1); return w.reduce((a, b) => a + b, 0) / w.length; };
  const sales = getSales().filter((s) => s.status === "done");
  const inRange = sales.filter((s) => s.sale_date >= from && s.sale_date <= today);
  const kitsOf = (xs: typeof sales) => xs.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.qty, 0), 0);
  const kitsSeries = cur.map((d) => kitsOf(sales.filter((s) => s.sale_date === d.date)));
  const prevKits = kitsOf(sales.filter((s) => s.sale_date >= prevFrom && s.sale_date <= prevTo));

  // Sales by device (the donut), the best labs and reps.
  const byDev = new Map<string, number>();
  for (const s of inRange) for (const l of s.lines) if (!l.is_free) byDev.set(l.device_name || "بدون جهاز", (byDev.get(l.device_name || "بدون جهاز") ?? 0) + l.line_total);
  const devices = [...byDev].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const top = devices.slice(0, 4), rest = devices.slice(4).reduce((a, d) => a + d.value, 0);
  const sum = (key: (s: (typeof sales)[number]) => string | null | undefined) => {
    const m = new Map<string, { net: number; n: number }>();
    for (const s of inRange) { const k = key(s); if (!k) continue; const v = m.get(k) ?? { net: 0, n: 0 }; m.set(k, { net: v.net + s.net_total, n: v.n + 1 }); }
    return [...m].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.net - a.net).slice(0, 5);
  };

  // Invoices per day over the last 20 weeks (columns of Saturday → Friday).
  const hStart = addDays(today, -(weekday(today) + 19 * 7));
  const counts = new Map<string, number>();
  for (const s of sales) if (s.sale_date >= hStart) counts.set(s.sale_date, (counts.get(s.sale_date) ?? 0) + 1);
  const heat: { date: string; value: number }[] = [];
  for (let d = hStart; d <= today; d = addDays(d, 1)) heat.push({ date: d, value: counts.get(d) ?? 0 });

  const step = Math.max(1, Math.round(days / 6));
  return {
    from, to: today, days,
    kpis: [
      { key: "net", label: "صافي المبيعات", value: now.net, change: pct(now.net, before.net), spark: cur.map((d) => d.net), money: true },
      { key: "invoices", label: "الفواتير", value: now.invoices, change: pct(now.invoices, before.invoices), spark: cur.map((d) => d.invoices) },
      { key: "kits", label: "الكتات المبيوعة", value: kitsOf(inRange), change: pct(kitsOf(inRange), prevKits), spark: kitsSeries },
      { key: "profit", label: "صافي الربح", value: now.profit, change: pct(now.profit, before.profit), spark: cur.map((d) => d.profit), money: true },
    ],
    trend: { now: cur.map((_, i) => Math.round(avg(cur.map((d) => d.net), i))), before: prev.map((_, i) => Math.round(avg(prev.map((d) => d.net), i))), labels: cur.map((d, i) => (i % step === 0 || i === cur.length - 1 ? d.date.slice(5) : "")) },
    devices: [...top, ...(rest ? [{ label: "أخرى", value: rest }] : [])], devicesTotal: devices.reduce((a, d) => a + d.value, 0),
    heat, labs: sum((s) => s.lab_name), reps: sum((s) => s.rep),
  };
}
export type AnalyticsData = ReturnType<typeof analyticsData>;

// ── «لوحة المهام»: quotes / reps' orders, and fault tickets ─────────────────
const BK = "station.board.v1";
type Stages = Record<string, string>;
const stages = () => readLS<Stages>(BK, {});
const setStage = (key: string, stage: string | null) => { const s = { ...stages() }; if (stage) s[key] = stage; else delete s[key]; writeLS(BK, s); };

export const QUOTE_STAGES = [
  { id: "new", label: "جديد", tone: "bg-slate-400" },
  { id: "sent", label: "مُرسل للمختبر", tone: "bg-amber-400" },
  { id: "accepted", label: "مقبول", tone: "bg-indigo-500" },
  { id: "done", label: "تحوّل إلى فاتورة", tone: "bg-emerald-500" },
] as const;
export type QuoteStage = (typeof QUOTE_STAGES)[number]["id"];
export interface QuoteCard { id: string; ref: string; lab: string; rep: string | null; total: number; kits: number; date: string; until: string; days: number; rep_order: boolean; stage: QuoteStage; devices: string[]; progress: number }

/** Open quotes and the reps' orders turned into quotes, by stage (a converted one is «done»). */
export function quoteBoard(today = todayYmd()): QuoteCard[] {
  const st = stages();
  return getQuotes().filter((q) => { const s = quoteState(q, today); return s === "open" || (s === "converted" && q.date >= addDays(today, -30)); })
    .map((q: Quote) => {
      const stage: QuoteStage = q.status === "converted" ? "done" : (["sent", "accepted"].includes(st[`q:${q.id}`]) ? st[`q:${q.id}`] : "new") as QuoteStage;
      const days = Math.round((Date.parse(q.valid_until) - Date.parse(today)) / 86400000);
      return {
        id: q.id, ref: q.quote_ref, lab: q.lab_name, rep: q.rep, total: q.net_total, kits: q.lines.reduce((a, l) => a + l.qty, 0), date: q.date, until: q.valid_until, days,
        rep_order: q.origin === "rep", stage, devices: [...new Set(q.lines.map((l) => l.device_name).filter(Boolean) as string[])].slice(0, 2),
        progress: { new: 15, sent: 45, accepted: 75, done: 100 }[stage],
      };
    }).sort((a, b) => a.until.localeCompare(b.until));
}
/** Moves a quote between «جديد / مُرسل / مقبول» (turning it into an invoice is done on the sales board). */
export function moveQuote(id: string, stage: QuoteStage): void {
  if (stage === "done") return;
  setStage(`q:${id}`, stage === "new" ? null : stage);
}

export const TICKET_STAGES = [
  { id: "open", label: "مفتوح", tone: "bg-slate-400" },
  { id: "working", label: "قيد العمل", tone: "bg-amber-400" },
  { id: "part", label: "بانتظار قطعة", tone: "bg-indigo-500" },
  { id: "done", label: "مُغلق", tone: "bg-emerald-500" },
] as const;
export type TicketStage = (typeof TICKET_STAGES)[number]["id"];
export interface TicketCard { id: string; ref: string; lab: string; model: string; problem: string; urgent: boolean; opened: string; age: number; stage: TicketStage; tech: string | null; progress: number }

/** Fault tickets by stage: open ones by their stage here, closed ones (the last 30 days) as «done». */
export function ticketBoard(today = todayYmd()): TicketCard[] {
  const st = stages();
  const units = new Map(getUnits().map((u) => [u.id, u]));
  return getTickets().filter((t: Ticket) => t.status === "open" || (t.closed ?? "") >= addDays(today, -30))
    .map((t) => {
      const stage: TicketStage = t.status === "done" ? "done" : (["working", "part"].includes(st[`t:${t.id}`]) ? st[`t:${t.id}`] : "open") as TicketStage;
      return {
        id: t.id, ref: t.ticket_ref, lab: t.lab_name, model: units.get(t.unit_id)?.model ?? "جهاز", problem: t.problem, urgent: t.urgent, opened: t.opened,
        age: Math.round((Date.parse(today) - Date.parse(t.opened)) / 86400000), stage, tech: t.tech ?? null, progress: { open: 10, working: 50, part: 70, done: 100 }[stage],
      };
    }).sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.opened.localeCompare(b.opened));
}
/** Moves a ticket; into «مُغلق» it is closed with what was done, out of it it is opened again. */
export async function moveTicket(id: string, stage: TicketStage, fix?: string): Promise<{ ok: boolean; error?: string }> {
  const t = getTickets().find((x) => x.id === id);
  if (!t) return { ok: false, error: "البلاغ غير موجود" };
  if (stage === "done") {
    if (t.status === "done") return { ok: true };
    const r = await closeTicket(id, { fix: fix?.trim() || "أُغلق من لوحة المهام" });
    if (r.ok) setStage(`t:${id}`, null);
    return r;
  }
  if (t.status === "done") await reopenTicket(id);
  setStage(`t:${id}`, stage === "open" ? null : stage);
  return { ok: true };
}

/** The labs, for the avatars of the lists. */
export const labNames = () => getLabs().map((l) => l.name);
