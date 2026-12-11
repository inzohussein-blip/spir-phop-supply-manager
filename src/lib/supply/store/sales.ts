"use client";

/** Sales: invoices (their lines, totals and stock), the trash, payments, returns, special prices and promotions. Part of lib/supply/store (see store.ts). */

import { readLS, writeLS, newId, todayYmd } from "@/lib/local/util";
import type { SaleInput } from "@/lib/supply/types";
import { K, type Lab, type LineLot, type Payment, type Promo, type ReturnLine, type Sale, type SaleLine, type SaleReturn, getItems, getLabPrices, getLabs, getLots, getMoves, getPayments, getPromos, getReturns, getSales, getTrash, saleRef } from "./base";
import { type Op, allocate, applyOps, deviceOf, getPrefsLite, lineOps, nextNumber, round, saleDate } from "./internal";
import { lotBalances, lotCosts } from "./stock";

type CleanLine = { itemId: string; qty: number; unitPrice: number; discountPct: number; discountAmount?: number; isFree: boolean; note: string; lotId?: string };
function cleanLines(input: SaleInput): CleanLine[] {
  return (Array.isArray(input?.lines) ? input.lines : [])
    .map((l) => ({
      itemId: String(l.itemId ?? ""),
      qty: Math.round(Number(l.qty)),
      unitPrice: Math.max(0, Number(l.unitPrice) || 0),
      discountPct: Math.min(100, Math.max(0, Number(l.discountPct) || 0)),
      ...(l.discountAmount != null && Number(l.discountAmount) > 0 ? { discountAmount: Math.max(0, Math.round(Number(l.discountAmount))) } : {}),
      isFree: l.isFree === true,
      note: String(l.note ?? "").trim().slice(0, 200),
      ...(l.lotId ? { lotId: String(l.lotId).slice(0, 60) } : {}),
    }))
    .filter((l) => l.itemId && l.qty > 0);
}
const qtyByItem = (xs: { id: string; qty: number }[]) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x.id, (m.get(x.id) ?? 0) + x.qty);
  return m;
};
type Totals = Pick<Sale, "gross_total" | "discount_total" | "free_value" | "net_total" | "cost_total" | "rounding">;

/**
 * The lines and totals of a sale (or a quotation). With `stock`, the quantities are checked
 * against the stock and taken from the batches first expiring first; `giveBack` is an edited
 * invoice's old lines, whose stock counts as available again.
 */
export function buildSale(input: SaleInput, opts: { stock?: boolean; giveBack?: SaleLine[] } = {}):
  { ok: false; error: string } | { ok: true; lines: SaleLine[]; need: Map<string, number>; totals: Totals } {
  const stock = opts.stock !== false;
  const lines = cleanLines(input);
  if (!lines.length) return { ok: false, error: "أضف مادة واحدة على الأقل" };
  const byId = new Map(getItems().map((i) => [i.id, i]));
  if (lines.some((l) => !byId.has(l.itemId))) return { ok: false, error: "مادة غير موجودة — حدّث الصفحة" };
  const back = qtyByItem((opts.giveBack ?? []).map((l) => ({ id: l.item_id, qty: l.qty })));
  const need = qtyByItem(lines.map((l) => ({ id: l.itemId, qty: l.qty })));
  if (stock) {
    const short = [...need].filter(([id, q]) => byId.get(id)!.quantity + (back.get(id) ?? 0) < q)
      .map(([id]) => `${byId.get(id)!.name} (المتوفر ${byId.get(id)!.quantity + (back.get(id) ?? 0)})`);
    if (short.length) return { ok: false, error: `الكمية غير كافية في المخزن: ${short.join("، ")}` };
  }
  // Batch balances, with what the edited invoice held put back.
  const free = lotBalances();
  for (const l of opts.giveBack ?? []) for (const x of l.lots ?? []) free.set(x.lot_id, (free.get(x.lot_id) ?? 0) + x.qty);
  const lots = getLots();
  // «كلفة لكل دفعة» (Settings): a line costs what its batches cost to buy; otherwise the item's average.
  const lotCost = readLS<{ lotCost?: boolean }>(K.prefs, {}).lotCost === true ? lotCosts() : null;

  let gross = 0, discount = 0, freeValue = 0, net = 0, cost = 0;
  const saleLines: SaleLine[] = lines.map((l) => {
    const it = byId.get(l.itemId)!;
    const dev = deviceOf(it.deviceId);
    // A free line counts at its price in the total and comes off again as a discount (its net is 0).
    const lineGross = round(l.qty * l.unitPrice);
    // A discount typed as an amount comes off as it is (never more than the line); else its percentage.
    const lineDiscount = l.isFree ? lineGross : l.discountAmount != null ? Math.min(lineGross, l.discountAmount) : round((lineGross * l.discountPct) / 100);
    const pct = l.isFree ? 0 : l.discountAmount != null ? (lineGross ? Math.round((lineDiscount / lineGross) * 10000) / 100 : 0) : l.discountPct;
    const lineTotal = lineGross - lineDiscount;
    gross += lineGross;
    discount += lineDiscount;
    net += lineTotal;
    if (l.isFree) freeValue += round(l.qty * l.unitPrice);
    const taken = stock ? allocate(it.id, l.qty, free, lots, l.lotId) : [];
    const lotted = taken.reduce((a, x) => a + x.qty, 0);
    const unitCost = lotCost && taken.length
      ? round((taken.reduce((a, x) => a + x.qty * (lotCost.get(x.lot_id) ?? it.cost), 0) + (l.qty - lotted) * it.cost) / l.qty)
      : it.cost;
    cost += l.qty * unitCost;
    return {
      item_id: it.id, item_name: it.name, device_name: dev?.name ?? null, device_kind: dev?.kind ?? null,
      qty: l.qty, unit_price: l.unitPrice, discount_pct: pct, ...(!l.isFree && l.discountAmount != null ? { discount_amount: lineDiscount } : {}), is_free: l.isFree,
      line_gross: lineGross, line_discount: lineDiscount, line_total: lineTotal, unit_cost: unitCost, note: l.note || null,
      ...(taken.length ? { lots: taken } : {}),
    };
  });
  // «تقريب المجموع» (Settings): the net down to the nearest step, the difference inside the discount.
  const step = Math.round(Number(input.roundTo) || 0);
  const rounding = step > 0 ? Math.round(net) % step : 0;
  if (rounding > 0) { net -= rounding; discount += rounding; }
  return { ok: true, lines: saleLines, need, totals: { gross_total: gross, discount_total: discount, free_value: freeValue, net_total: net, cost_total: round(cost), ...(rounding > 0 ? { rounding } : {}) } };
}

/** Cash or credit, and a credit invoice's due date (optional). */
function payOf(input: SaleInput): Pick<Sale, "pay" | "due_date"> {
  if (input.pay !== "credit") return { pay: "cash", due_date: undefined };
  // The due date is optional: none chosen, none kept (never counted overdue).
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(input.due_date ?? "")) ? String(input.due_date) : undefined;
  return { pay: "credit", due_date: due };
}


/**
 * Save a direct sale. Prices and discounts come from the cashier; names, devices, cost and stock
 * are read here. Free items cost nothing on the invoice but still leave the stock. A credit
 * invoice may come with a first payment (`paid_now`).
 */
export async function createSale(input: SaleInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const lab = getLabs().find((l) => l.id === input?.labId);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const b = buildSale(input);
  if (!b.ok) return b;
  const date = saleDate(input.date);
  const num = nextNumber(K.counter, [...getSales(), ...getTrash()].map((x) => ({ no: x.sale_no, ref: x.sale_ref })), 1000);
  const sale: Sale = {
    id: newId(),
    sale_no: num.no,
    sale_ref: num.ref,
    sale_date: date,
    lab_id: lab.id,
    lab_name: lab.name,
    ...b.totals,
    status: "done",
    notes: String(input.notes ?? "").trim().slice(0, 500) || null,
    rep: String(input.rep ?? "").trim().slice(0, 80) || null,
    lines: b.lines,
    created_at: Date.now(),
    ...payOf(input),
    ...(input.quote_id ? { quote_id: String(input.quote_id) } : {}),
  };
  writeLS(K.sales, [...getSales(), sale]);
  applyOps(sale.lines.flatMap((l) => lineOps(l, -1, { saleId: sale.id })));
  const first = Math.min(sale.net_total, Math.max(0, Math.round(Number(input.paid_now) || 0)));
  if (sale.pay === "credit" && first > 0) await addPayment({ lab_id: lab.id, amount: first, date, sale_id: sale.id, note: "دفعة عند البيع" });
  return { ok: true, id: sale.id };
}

/**
 * Edit a saved invoice (same number and first-saved time): its old lines go back to the stock
 * (into the batches they came from) and the new ones are taken, first expiring first.
 */
export async function updateSale(id: string, input: SaleInput): Promise<{ ok: boolean; id?: string; error?: string }> {
  const old = getSales().find((s) => s.id === id);
  if (!old) return { ok: false, error: "الفاتورة غير موجودة" };
  if (old.status !== "done") return { ok: false, error: "الفاتورة ملغاة — لا يمكن تعديلها" };
  if (hasReturns(id)) return { ok: false, error: "على الفاتورة مرتجع — احذف المرتجع أولاً لتعديلها" };
  const lab = getLabs().find((l) => l.id === input?.labId);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const b = buildSale(input, { giveBack: old.lines });
  if (!b.ok) return b;
  const date = saleDate(input.date);
  const next: Sale = {
    ...old,
    sale_date: date,
    lab_id: lab.id,
    lab_name: lab.name,
    ...b.totals,
    notes: String(input.notes ?? "").trim().slice(0, 500) || null,
    rep: String(input.rep ?? "").trim().slice(0, 80) || null,
    lines: b.lines,
    edited_at: Date.now(),
    ...payOf(input),
  };
  writeLS(K.sales, getSales().map((s) => (s.id === id ? next : s)));
  applyOps([
    ...old.lines.flatMap((l) => lineOps(l, 1, { saleId: id, note: "تعديل فاتورة" })),
    ...next.lines.flatMap((l) => lineOps(l, -1, { saleId: id, note: "تعديل فاتورة" })),
  ]);
  return { ok: true, id };
}

/** The lab with this name — added to the labs directory when it is new (the order board). */
export function ensureLab(name: string, extra: { phone?: string; city?: string } = {}): string | null {
  const nm = name.trim().slice(0, 120);
  if (!nm) return null;
  const labs = getLabs();
  const found = labs.find((l) => l.name.trim().toLowerCase() === nm.toLowerCase());
  if (found) {
    const phone = extra.phone?.trim() || undefined, city = extra.city?.trim() || undefined;
    if ((phone && phone !== found.phone) || (city && city !== found.city)) {
      writeLS(K.labs, labs.map((l) => (l.id === found.id ? { ...l, phone: phone ?? l.phone, city: city ?? l.city } : l)));
    }
    return found.id;
  }
  const lab: Lab = { id: newId(), name: nm, phone: extra.phone?.trim() || undefined, city: extra.city?.trim() || undefined, is_active: true, created_at: Date.now() };
  writeLS(K.labs, [...labs, lab]);
  return lab.id;
}
/** A lab's balance fields (debts page). */
export async function setLabAccount(id: string, v: { opening_balance?: number | null; credit_limit?: number | null }): Promise<void> {
  const num = (x: number | null | undefined) => (x == null || !Number.isFinite(x) || x === 0 ? undefined : Math.round(x));
  writeLS(K.labs, getLabs().map((l) => (l.id !== id ? l : {
    ...l,
    ...(v.opening_balance !== undefined ? { opening_balance: num(v.opening_balance) } : {}),
    ...(v.credit_limit !== undefined ? { credit_limit: num(v.credit_limit) } : {}),
  })));
}

// ── Trash («سلة المحذوفات») ──────────────────────────────────────────────────
/** Move invoices to the trash; the items of a valid one go back to the stock. An invoice with a
 *  return stays (delete the return first). Returns how many moved. */
export async function trashSales(ids: string[]): Promise<number> {
  const set = new Set(ids.filter((id) => !hasReturns(id)));
  const sales = getSales();
  const out = sales.filter((s) => set.has(s.id));
  if (!out.length) return 0;
  writeLS(K.sales, sales.filter((s) => !set.has(s.id)));
  writeLS(K.trash, [...getTrash(), ...out.map((s) => ({ ...s, deleted_at: Date.now() }))]);
  applyOps(out.filter((s) => s.status === "done").flatMap((s) => s.lines.flatMap((l) => lineOps(l, 1, { saleId: s.id, note: "حذف فاتورة" }))));
  return out.length;
}
/** Bring an invoice back from the trash (its items leave the stock again, first expiring first). */
export async function restoreSale(id: string): Promise<{ ok: boolean; error?: string }> {
  const s = getTrash().find((x) => x.id === id);
  if (!s) return { ok: false, error: "غير موجودة في السلة" };
  let lines = s.lines;
  if (s.status === "done") {
    const need = qtyByItem(s.lines.map((l) => ({ id: l.item_id, qty: l.qty })));
    const items = new Map(getItems().map((i) => [i.id, i]));
    const short = [...need].filter(([iid, q]) => (items.get(iid)?.quantity ?? 0) < q).map(([iid]) => items.get(iid)?.name ?? "مادة محذوفة");
    if (short.length) return { ok: false, error: `الكمية غير كافية في المخزن: ${short.join("، ")}` };
    const free = lotBalances();
    const lots = getLots();
    lines = s.lines.map((l) => { const taken = allocate(l.item_id, l.qty, free, lots); const { lots: _old, ...rest } = l; void _old; return taken.length ? { ...rest, lots: taken } : rest; });
    applyOps(lines.flatMap((l) => lineOps(l, -1, { saleId: s.id, note: "استعادة فاتورة" })));
  }
  const { deleted_at: _gone, ...back } = s;
  void _gone;
  writeLS(K.sales, [...getSales(), { ...back, lines }]);
  writeLS(K.trash, getTrash().filter((x) => x.id !== id));
  return { ok: true };
}
/** Delete for good (one invoice, or the whole trash). */
export async function purgeTrash(id?: string): Promise<void> {
  writeLS(K.trash, id ? getTrash().filter((x) => x.id !== id) : []);
}
/** Invoices in the trash longer than Settings → «مدة الاحتفاظ» are deleted for good. */
export function purgeExpiredTrash(now = Date.now()): number {
  const days = getPrefsLite().trashDays;
  if (!days) return 0;
  const trash = getTrash();
  const keep = trash.filter((x) => !x.deleted_at || now - x.deleted_at < days * 86_400_000);
  if (keep.length !== trash.length) writeLS(K.trash, keep);
  return trash.length - keep.length;
}

/** Cancel an invoice: its items go back to the stock (not with a return on it). */
/** What was paid on these invoices (receipts tied to them): kept as the lab's credit if they go. */
export const paidOnSales = (ids: string[]) => { const set = new Set(ids); return getPayments().filter((p) => p.sale_id && set.has(p.sale_id)).reduce((a, p) => a + p.amount, 0); };
/** The note shown before an invoice with payments is cancelled or deleted. */
export const paidNote = (ids: string[]) => { const v = paidOnSales(ids); return v > 0 ? `عليها دفعات بمبلغ ${v.toLocaleString("en-US")} — تبقى في حساب المختبر رصيداً له (تظهر في كشف حسابه).` : ""; };
export async function cancelSale(id: string): Promise<{ ok: boolean; error?: string }> {
  const sales = getSales();
  const s = sales.find((x) => x.id === id);
  if (!s || s.status !== "done") return { ok: false };
  if (hasReturns(id)) return { ok: false, error: "على الفاتورة مرتجع — احذف المرتجع أولاً" };
  writeLS(K.sales, sales.map((x) => (x.id === id ? { ...x, status: "cancelled" as const } : x)));
  applyOps(s.lines.flatMap((l) => lineOps(l, 1, { saleId: id, note: "إلغاء فاتورة" })));
  return { ok: true };
}

/** Mark invoices delivered to their labs (now), or not delivered again. */
export function setDelivered(ids: string[], on: boolean): number {
  const want = new Set(ids);
  let n = 0;
  const at = Date.now();
  writeLS(K.sales, getSales().map((x) => {
    if (!want.has(x.id) || !!x.delivered_at === on) return x;
    n++;
    if (on) return { ...x, delivered_at: at };
    const rest = { ...x };
    delete rest.delivered_at;
    return rest;
  }));
  return n;
}

/** What a lab paid for each item on its latest invoice that had it (item → unit price and discount %). */
export function lastLabPrices(labId: string): Map<string, { price: number; pct: number; date: string }> {
  const out = new Map<string, { price: number; pct: number; date: string }>();
  const mine = getSales().filter((x) => x.lab_id === labId && x.status === "done").sort((a, b) => b.created_at - a.created_at);
  for (const x of mine) for (const l of x.lines) if (!l.is_free && !out.has(l.item_id)) out.set(l.item_id, { price: l.unit_price, pct: l.discount_pct, date: x.sale_date });
  return out;
}

// ── Payments («التحصيل») ─────────────────────────────────────────────────────
/** What a lab owes now (as lib/supply/finance counts it: opening + credit invoices − credit returns − payments). */
function labBalance(labId: string): number {
  const lab = getLabs().find((l) => l.id === labId);
  const invoiced = getSales().filter((x) => x.status === "done" && x.lab_id === labId && x.pay === "credit").reduce((a, x) => a + x.net_total, 0);
  const returned = getReturns().filter((r) => r.lab_id === labId && r.refund === "credit").reduce((a, r) => a + r.total, 0);
  const paid = getPayments().filter((p) => p.lab_id === labId).reduce((a, p) => a + p.amount, 0);
  return (lab?.opening_balance ?? 0) + invoiced - returned - paid;
}
export async function addPayment(v: { lab_id: string; amount: number; date?: string; method?: Payment["method"]; note?: string; sale_id?: string; rep?: string; time?: string; received_by?: string; for_text?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const lab = getLabs().find((l) => l.id === v.lab_id);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const amount = Math.round(Number(v.amount) || 0);
  if (amount <= 0) return { ok: false, error: "أدخل مبلغاً صحيحاً" };
  const num = nextNumber(K.receiptCounter, getPayments().map((x) => ({ no: x.receipt_no, ref: x.receipt_ref })), 0);
  const prev = Math.round(labBalance(lab.id));
  const clip = (t: unknown, n: number) => String(t ?? "").trim().slice(0, n) || undefined;
  const time = /^\d{2}:\d{2}$/.test(String(v.time ?? "")) ? v.time : new Date().toTimeString().slice(0, 5);
  const pay: Payment = {
    id: newId(), receipt_no: num.no, receipt_ref: num.ref, lab_id: lab.id, lab_name: lab.name, date: saleDate(v.date), amount,
    method: v.method === "transfer" || v.method === "cheque" ? v.method : "cash",
    note: String(v.note ?? "").trim().slice(0, 300) || null, ...(v.sale_id ? { sale_id: v.sale_id } : {}), ...(v.rep ? { rep: String(v.rep).slice(0, 80) } : {}), created_at: Date.now(),
    time, received_by: clip(v.received_by, 80), for_text: clip(v.for_text, 200), prev_balance: prev, new_balance: prev - amount,
  };
  writeLS(K.payments, [...getPayments(), pay]);
  return { ok: true, id: pay.id };
}
export async function deletePayment(id: string): Promise<void> {
  writeLS(K.payments, getPayments().filter((p) => p.id !== id));
}

// ── Returns («المرتجعات») ─────────────────────────────────────────────────────
export const hasReturns = (saleId: string) => getReturns().some((r) => r.sale_id === saleId);
/** How much of each line of an invoice can still be returned (line index → quantity). */
export function returnable(sale: Sale): number[] {
  const back = new Map<number, number>();
  for (const r of getReturns()) if (r.sale_id === sale.id) for (const l of r.lines) back.set(l.line, (back.get(l.line) ?? 0) + l.qty);
  return sale.lines.map((l, i) => Math.max(0, l.qty - (back.get(i) ?? 0)));
}
/** Items given back from an invoice: they return to the stock (into their batches) and their
 *  value comes off the lab's balance («credit») or is paid back in cash. */
export async function createReturn(saleId: string, v: { lines: { line: number; qty: number }[]; refund?: "credit" | "cash"; date?: string; note?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const sale = getSales().find((s) => s.id === saleId);
  if (!sale || sale.status !== "done") return { ok: false, error: "الفاتورة غير موجودة أو ملغاة" };
  const left = returnable(sale);
  // Batches already given back per line.
  const backLots = new Map<string, number>();
  for (const r of getReturns()) if (r.sale_id === sale.id) for (const l of r.lines) for (const x of l.lots ?? []) backLots.set(`${l.line}:${x.lot_id}`, (backLots.get(`${l.line}:${x.lot_id}`) ?? 0) + x.qty);
  const lines: ReturnLine[] = [];
  for (const x of v.lines ?? []) {
    const i = Math.round(Number(x.line)), qty = Math.round(Number(x.qty));
    const sl = sale.lines[i];
    if (!sl || !(qty > 0)) continue;
    if (qty > (left[i] ?? 0)) return { ok: false, error: `لا يمكن إرجاع أكثر من المتبقي من «${sl.item_name}» (${left[i] ?? 0})` };
    const unit = sl.qty ? sl.line_total / sl.qty : 0;
    // Back into the batches it was taken from, the last taken first.
    let rest = qty;
    const lots: LineLot[] = [];
    for (const lt of [...(sl.lots ?? [])].reverse()) {
      if (rest <= 0) break;
      const can = lt.qty - (backLots.get(`${i}:${lt.lot_id}`) ?? 0);
      const take = Math.min(rest, Math.max(0, can));
      if (take > 0) { lots.push({ ...lt, qty: take }); rest -= take; }
    }
    lines.push({ line: i, item_id: sl.item_id, item_name: sl.item_name, qty, unit_price: Math.round(unit), amount: Math.round(unit * qty), unit_cost: sl.unit_cost, ...(lots.length ? { lots } : {}) });
  }
  if (!lines.length) return { ok: false, error: "حدّد كمية مادة واحدة على الأقل" };
  const num = nextNumber(K.returnCounter, getReturns().map((r) => ({ no: r.return_no, ref: r.return_ref })), 0);
  const ret: SaleReturn = {
    id: newId(), return_no: num.no, return_ref: num.ref, sale_id: sale.id, sale_ref: saleRef(sale), lab_id: sale.lab_id, lab_name: sale.lab_name,
    date: saleDate(v.date), refund: v.refund ?? (sale.pay === "credit" ? "credit" : "cash"),
    lines, total: lines.reduce((a, l) => a + l.amount, 0), cost_total: lines.reduce((a, l) => a + l.qty * l.unit_cost, 0),
    note: String(v.note ?? "").trim().slice(0, 300) || null, created_at: Date.now(),
  };
  writeLS(K.returns, [...getReturns(), ret]);
  applyOps(lines.flatMap((l) => {
    const lotted = (l.lots ?? []).reduce((a, x) => a + x.qty, 0);
    const ops: Op[] = (l.lots ?? []).map((x) => ({ itemId: l.item_id, qty: x.qty, kind: "return" as const, unit_cost: l.unit_cost, lotId: x.lot_id, returnId: ret.id, saleId: sale.id, note: "مرتجع" }));
    if (l.qty - lotted) ops.push({ itemId: l.item_id, qty: l.qty - lotted, kind: "return", unit_cost: l.unit_cost, returnId: ret.id, saleId: sale.id, note: "مرتجع" });
    return ops;
  }));
  return { ok: true, id: ret.id };
}
/** Undo a return: its items leave the stock again (when enough is there). */
export async function deleteReturn(id: string): Promise<{ ok: boolean; error?: string }> {
  const r = getReturns().find((x) => x.id === id);
  if (!r) return { ok: false };
  const moves = getMoves().filter((m) => m.returnId === id);
  const need = qtyByItem(moves.map((m) => ({ id: m.itemId, qty: m.qty })));
  const items = new Map(getItems().map((i) => [i.id, i]));
  const short = [...need].filter(([iid, q]) => (items.get(iid)?.quantity ?? 0) < q).map(([iid]) => items.get(iid)?.name ?? "مادة محذوفة");
  if (short.length) return { ok: false, error: `الكمية غير كافية في المخزن: ${short.join("، ")}` };
  applyOps(moves.map((m) => ({ itemId: m.itemId, qty: -m.qty, kind: "adjust" as const, unit_cost: m.unit_cost, lotId: m.lotId, saleId: r.sale_id, note: "حذف مرتجع" })));
  writeLS(K.returns, getReturns().filter((x) => x.id !== id));
  return { ok: true };
}

// ── Special prices and promotions ────────────────────────────────────────────
/** A lab's own price and discount for an item (null clears it). */
export async function setLabPrice(labId: string, itemId: string, v: { price?: number; discount_pct?: number } | null): Promise<void> {
  const id = `${labId}:${itemId}`;
  const rest = getLabPrices().filter((x) => x.id !== id);
  const price = v?.price != null && Number.isFinite(v.price) && v.price >= 0 ? Math.round(v.price) : undefined;
  const pct = v?.discount_pct != null && Number.isFinite(v.discount_pct) ? Math.min(100, Math.max(0, v.discount_pct)) : undefined;
  writeLS(K.labPrices, price == null && pct == null ? rest : [...rest, { id, lab_id: labId, item_id: itemId, price, discount_pct: pct }]);
}
/** The price and discount an item sells at to a lab: its own, else the list's. */
export function priceFor(labId: string | null | undefined, item: { id: string; price: number; discount_pct: number }): { price: number; pct: number; special: boolean } {
  const lp = labId ? getLabPrices().find((x) => x.id === `${labId}:${item.id}`) : undefined;
  if (!lp) return { price: Number(item.price) || 0, pct: Number(item.discount_pct) || 0, special: false };
  return { price: lp.price ?? (Number(item.price) || 0), pct: lp.discount_pct ?? (Number(item.discount_pct) || 0), special: true };
}
export async function savePromo(p: Omit<Promo, "id"> & { id?: string }): Promise<{ ok: boolean; error?: string }> {
  const buy = Math.round(Number(p.buy)), free = Math.round(Number(p.free));
  if (!(buy >= 1) || !(free >= 1)) return { ok: false, error: "حدّد «اشترِ» و«مجاناً» بأرقام صحيحة" };
  if (!p.item_id && !p.device_id) return { ok: false, error: "اختر مادة أو جهازاً" };
  const rec: Promo = { id: p.id || newId(), name: String(p.name ?? "").trim().slice(0, 80) || `${buy} + ${free}`, item_id: p.item_id || undefined, device_id: p.item_id ? undefined : p.device_id || undefined, buy, free, from: p.from || undefined, to: p.to || undefined, active: p.active !== false };
  writeLS(K.promos, [...getPromos().filter((x) => x.id !== rec.id), rec]);
  return { ok: true };
}
export async function deletePromo(id: string): Promise<void> {
  writeLS(K.promos, getPromos().filter((x) => x.id !== id));
}
/** The promotion that applies to an item on a date (an item's own before its device's). */
export function promoFor(item: { id: string; deviceId?: string }, date = todayYmd()): Promo | undefined {
  const live = getPromos().filter((p) => p.active && (!p.from || p.from <= date) && (!p.to || p.to >= date));
  return live.find((p) => p.item_id === item.id) ?? (item.deviceId ? live.find((p) => !p.item_id && p.device_id === item.deviceId) : undefined);
}
export const promoFree = (p: Promo | undefined, qty: number) => (p ? Math.floor(qty / p.buy) * p.free : 0);
