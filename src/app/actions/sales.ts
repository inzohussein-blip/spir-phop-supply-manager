"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx, type TxConn } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { takeForLine, giveBackLine } from "@/lib/panel/lots";
import { requestApproval, userLimits } from "@/lib/panel/control";
import { labAccounts } from "@/lib/panel/finance";

import type { SaleInput } from "@/lib/supply/types";
export type { SaleInput, SaleLineInput } from "@/lib/supply/types";

const round = (v: number) => Math.round(v);
type Res = { ok: boolean; id?: string; error?: string; approval?: number };

/**
 * What in an invoice is past the user's limits (an admin has none): the discount it carries (free
 * items included) above the user's most, or a credit invoice taking the lab past its credit limit.
 */
async function overLimits(u: { id: string; role: string }, labId: string, t: { gross: number; discount: number; net: number }, pay: string, paidNow: number, editing?: string): Promise<string[]> {
  if (u.role === "admin") return [];
  const lim = await userLimits(u.id);
  const out: string[] = [];
  const pct = t.gross > 0 ? (t.discount / t.gross) * 100 : 0;
  if (lim.max_discount != null && pct > lim.max_discount + 0.001) out.push(`خصم ${pct.toFixed(1)}% وحدّك ${lim.max_discount}%`);
  if (pay === "credit" && !lim.can_over_limit) {
    const [acc] = await labAccounts(labId);
    const was = editing ? acc?.credits.find((c) => c.id === editing)?.remaining ?? 0 : 0;
    if (acc && acc.limit > 0 && acc.balance - was + t.net - paidNow > acc.limit)
      out.push(`يتجاوز سقف دين المختبر (${acc.limit.toLocaleString("en-US")}) — رصيده ${acc.balance.toLocaleString("en-US")}`);
  }
  return out;
}
type ItemRow = { id: string; name: string; cost: string; quantity: number; device_name: string | null; device_kind: string | null };

function cleanLines(input: SaleInput) {
  return (Array.isArray(input?.lines) ? input.lines : [])
    .map((l) => ({
      itemId: String(l.itemId ?? ""),
      qty: Math.round(Number(l.qty)),
      unitPrice: Math.max(0, Number(l.unitPrice) || 0),
      discountPct: Math.min(100, Math.max(0, Number(l.discountPct) || 0)),
      isFree: l.isFree === true,
      note: String(l.note ?? "").trim().slice(0, 200),
    }))
    .filter((l) => l.itemId && l.qty > 0);
}

/**
 * The invoice's lines and totals from what the cashier chose (prices and discounts may differ from
 * the list; names, devices and cost are read here). `giveBack`: what an edited invoice already
 * holds of each item, counted as available again.
 */
async function build(input: SaleInput, giveBack = new Map<string, number>()) {
  const lines = cleanLines(input);
  if (!lines.length) return { ok: false as const, error: "أضف مادة واحدة على الأقل" };
  const ids = [...new Set(lines.map((l) => l.itemId))];
  const items = await query<ItemRow>(
    `select i.id, i.name, i.cost, i.quantity, d.name as device_name, d.kind as device_kind
       from items i left join devices d on d.id = i.device_id
      where i.id = any($1)`,
    [ids]
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  if (items.length !== ids.length) return { ok: false as const, error: "مادة غير موجودة — حدّث الصفحة" };
  // Enough stock for every item (the same item may be on two lines, e.g. sold + free).
  const need = new Map<string, number>();
  for (const l of lines) need.set(l.itemId, (need.get(l.itemId) ?? 0) + l.qty);
  const free = (id: string) => byId.get(id)!.quantity + (giveBack.get(id) ?? 0);
  const short = [...need].filter(([id, q]) => free(id) < q).map(([id]) => `${byId.get(id)!.name} (المتوفر ${free(id)})`);
  if (short.length) return { ok: false as const, error: `الكمية غير كافية في المخزن: ${short.join("، ")}` };

  let gross = 0, discount = 0, freeValue = 0, net = 0, cost = 0;
  const rows = lines.map((l) => {
    const it = byId.get(l.itemId)!;
    // A free line counts at its price in the total and comes off again as a discount (its net is 0).
    const lineGross = round(l.qty * l.unitPrice);
    const lineDiscount = l.isFree ? lineGross : round((lineGross * l.discountPct) / 100);
    const lineTotal = lineGross - lineDiscount;
    gross += lineGross;
    discount += lineDiscount;
    net += lineTotal;
    if (l.isFree) freeValue += round(l.qty * l.unitPrice);
    cost += l.qty * Number(it.cost);
    return { ...l, it, lineGross, lineDiscount, lineTotal };
  });
  return { ok: true as const, rows, totals: { gross, discount, free: freeValue, net, cost: round(cost) } };
}
type Built = Extract<Awaited<ReturnType<typeof build>>, { ok: true }>;

async function writeLines(c: TxConn, saleId: string, b: Built, userId: string) {
  for (const r of b.rows) {
    const li = await c.query(
      `insert into sale_items (sale_id, item_id, item_name, device_name, device_kind, qty, unit_price, discount_pct, is_free,
                               line_gross, line_discount, line_total, unit_cost, note)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [saleId, r.itemId, r.it.name, r.it.device_name, r.it.device_kind, r.qty, r.unitPrice, r.isFree ? 0 : r.discountPct, r.isFree,
       r.lineGross, r.lineDiscount, r.lineTotal, r.it.cost, r.note || null]
    );
    const upd = await c.query(`update items set quantity = quantity - $1 where id = $2 and quantity >= $1`, [r.qty, r.itemId]);
    if (!upd.rowCount) throw new Error("stock");
    // First expiring batches first (Settings has no switch: stock with no batch simply follows).
    await takeForLine(c, { saleItemId: String(li.rows[0].id), saleId, itemId: r.itemId, qty: r.qty, kind: r.isFree ? "free" : "sale", unitCost: r.it.cost, userId });
  }
}
/** Put an invoice's items back in the stock, to the batches they came from (cancel, delete, edit). */
async function giveBackLines(c: TxConn, saleId: string, userId: string, note: string) {
  const lines = await c.query(`select id, item_id, qty, unit_cost from sale_items where sale_id = $1 and item_id is not null`, [saleId]);
  for (const l of lines.rows) {
    await c.query(`update items set quantity = quantity + $1 where id = $2`, [l.qty, l.item_id]);
    await giveBackLine(c, { saleItemId: String(l.id), saleId, itemId: String(l.item_id), qty: Number(l.qty), unitCost: l.unit_cost as string, userId, note });
  }
}
/** Cash, or credit with its due date (Settings → «مدة السداد»). */
async function payOf(input: SaleInput, date: string): Promise<{ pay: "cash" | "credit"; due: string | null }> {
  if (input.pay !== "credit") return { pay: "cash", due: null };
  const days = (await getPanelPrefs()).creditDays;
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return { pay: "credit", due: isoDate(input.due_date, d.toISOString().slice(0, 10)) };
}

/** An invoice with a return on it stays as it is (delete the return first). */
async function hasReturns(saleId: string): Promise<boolean> {
  await ensurePanel();
  return !!(await queryOne(`select 1 from sale_returns where sale_id = $1 limit 1`, [saleId]));
}

function touched(id?: string) {
  for (const p of ["/sales", "/inventory", "/", "/debts", "/trash", "/quotes", "/returns"]) revalidatePath(p);
  if (id) revalidatePath(`/sales/${id}`);
}

/**
 * Save a direct sale. Free items cost nothing on the invoice but still leave the stock. A credit
 * invoice goes on the lab's balance; what it paid at once is its first receipt.
 */
export async function createSale(input: SaleInput): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const lab = await queryOne<{ id: string; name: string }>(`select id, name from labs where id = $1`, [String(input?.labId ?? "")]);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const b = await build(input);
  if (!b.ok) return b;
  const date = isoDate(input.date, today());
  const { pay, due } = await payOf(input, date);
  const paidNow = pay === "credit" ? Math.min(b.totals.net, Math.max(0, round(Number(input.paid_now) || 0))) : 0;
  // From an open quotation (/pos?quote=): it closes as «تحوّل إلى فاتورة».
  const quoteId = input.quote_id ? (await queryOne<{ id: string }>(`select id from quotes where id = $1 and status = 'open'`, [String(input.quote_id)]))?.id ?? null : null;
  const over = await overLimits(u, lab.id, b.totals, pay, paidNow);
  if (over.length) {
    const no = await requestApproval({ kind: "sale", title: `فاتورة لـ ${lab.name} — ${b.totals.net.toLocaleString("en-US")}`, reason: over.join("؛ "), amount: b.totals.net, payload: { input }, userId: u.id });
    return { ok: false, approval: no, error: `تحتاج موافقة المدير (${over.join("؛ ")}) — أُرسل الطلب رقم ${no} إلى «الموافقات»` };
  }

  const id = await tx(async (c) => {
    const s = await c.query(
      `insert into sales (lab_id, lab_name, sale_date, gross_total, discount_total, free_value, net_total, cost_total, notes, created_by, pay, due_date, quote_id, rep)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [lab.id, lab.name, date, b.totals.gross, b.totals.discount, b.totals.free, b.totals.net, b.totals.cost,
       String(input.notes ?? "").trim().slice(0, 500) || null, u.id, pay, due, quoteId, String(input.rep ?? "").trim().slice(0, 80) || null]
    );
    const saleId = String(s.rows[0].id);
    await writeLines(c, saleId, b, u.id);
    if (quoteId) await c.query(`update quotes set status = 'converted', sale_id = $2 where id = $1 and status = 'open'`, [quoteId, saleId]);
    if (paidNow > 0) {
      await c.query(`insert into payments (lab_id, lab_name, pay_date, amount, note, sale_id, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
        [lab.id, lab.name, date, paidNow, "دفعة عند البيع", saleId, u.id]);
    }
    return saleId;
  }).catch(() => null);
  if (!id) return { ok: false, error: "تغيّر المخزن أثناء الحفظ — أعد المحاولة" };

  await logAudit("sale.created", "sale", id, { lab: lab.name, net: b.totals.net, pay });
  touched();
  return { ok: true, id };
}

/** Change a saved invoice: its old items go back to the stock, the new ones leave it. */
export async function updateSale(id: string, input: SaleInput): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const old = await queryOne<{ id: string; status: string; lab_id: string | null }>(`select id, status, lab_id from sales where id = $1`, [id]);
  if (!old || old.status !== "done") return { ok: false, error: "لا يمكن تعديل هذه الفاتورة" };
  if (await hasReturns(id)) return { ok: false, error: "على الفاتورة مرتجع — احذف المرتجع أولاً" };
  const lab = await queryOne<{ id: string; name: string }>(`select id, name from labs where id = $1`, [String(input?.labId ?? "")]);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const held = await query<{ item_id: string; qty: number }>(`select item_id, sum(qty)::int as qty from sale_items where sale_id = $1 and item_id is not null group by item_id`, [id]);
  const b = await build(input, new Map(held.map((h) => [h.item_id, h.qty])));
  if (!b.ok) return b;
  const date = isoDate(input.date, today());
  const { pay, due } = await payOf(input, date);
  const over = await overLimits(u, lab.id, b.totals, pay, 0, id);
  if (over.length) return { ok: false, error: `التعديل يتجاوز حدّك (${over.join("؛ ")}) — يعدّله المدير` };

  const ok = await tx(async (c) => {
    await giveBackLines(c, id, u.id, "تعديل فاتورة");
    await c.query(`delete from sale_items where sale_id = $1`, [id]);
    await c.query(
      `update sales set lab_id = $2, lab_name = $3, sale_date = $4, gross_total = $5, discount_total = $6, free_value = $7,
              net_total = $8, cost_total = $9, notes = $10, pay = $11, due_date = $12, edited_at = now(), rep = $13
        where id = $1`,
      [id, lab.id, lab.name, date, b.totals.gross, b.totals.discount, b.totals.free, b.totals.net, b.totals.cost,
       String(input.notes ?? "").trim().slice(0, 500) || null, pay, due, String(input.rep ?? "").trim().slice(0, 80) || null]
    );
    await writeLines(c, id, b, u.id);
    return true;
  }).catch(() => false);
  if (!ok) return { ok: false, error: "تغيّر المخزن أثناء الحفظ — أعد المحاولة" };
  await logAudit("sale.edited", "sale", id, { lab: lab.name, net: b.totals.net });
  touched(id);
  return { ok: true, id };
}

/** Cancel an invoice (admin): its items go back to the stock. */
export async function cancelSale(id: string): Promise<{ ok: boolean }> {
  const u = await requireRole();
  if (!u) return { ok: false };
  if (await hasReturns(id)) return { ok: false };
  const done = await tx(async (c) => {
    const s = await c.query(`update sales set status = 'cancelled' where id = $1 and status = 'done' returning id`, [id]);
    if (!s.rowCount) return false;
    await giveBackLines(c, id, u.id, "إلغاء فاتورة");
    return true;
  });
  if (done) await logAudit("sale.cancelled", "sale", id);
  touched(id);
  return { ok: done };
}

/** Move invoices to the trash (admin); the items of a valid one go back to the stock. */
export async function trashSales(ids: string[]): Promise<{ ok: boolean; count: number }> {
  const u = await requireRole();
  if (!u) return { ok: false, count: 0 };
  await ensurePanel();
  let count = 0;
  for (const id of ids.slice(0, 500)) {
    if (await hasReturns(id)) continue;
    const moved = await tx(async (c) => {
      const s = await c.query(`update sales set status_before = status, status = 'deleted', deleted_at = now() where id = $1 and status <> 'deleted' returning status_before`, [id]);
      if (!s.rowCount) return false;
      if (s.rows[0].status_before === "done") await giveBackLines(c, id, u.id, "حذف فاتورة");
      return true;
    }).catch(() => false);
    if (moved) { count++; await logAudit("sale.deleted", "sale", id); }
  }
  touched();
  return { ok: count > 0, count };
}

/** Bring an invoice back from the trash (its items leave the stock again). */
export async function restoreSale(id: string): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const s = await queryOne<{ status_before: string | null }>(`select status_before from sales where id = $1 and status = 'deleted'`, [id]);
  if (!s) return { ok: false, error: "غير موجودة في السلة" };
  const back = s.status_before === "cancelled" ? "cancelled" : "done";
  const ok = await tx(async (c) => {
    if (back === "done") {
      const lines = await c.query(`select id, item_id, qty, unit_cost, is_free from sale_items where sale_id = $1 and item_id is not null`, [id]);
      for (const l of lines.rows) {
        const upd = await c.query(`update items set quantity = quantity - $1 where id = $2 and quantity >= $1`, [l.qty, l.item_id]);
        if (!upd.rowCount) throw new Error("stock");
        await takeForLine(c, { saleItemId: String(l.id), saleId: id, itemId: String(l.item_id), qty: Number(l.qty), kind: l.is_free ? "free" : "sale", unitCost: l.unit_cost as string, userId: u.id, note: "استعادة فاتورة" });
      }
    }
    await c.query(`update sales set status = $2, status_before = null, deleted_at = null where id = $1`, [id, back]);
    return true;
  }).catch(() => false);
  if (!ok) return { ok: false, error: "الكمية غير كافية في المخزن لاستعادتها" };
  await logAudit("sale.restored", "sale", id);
  touched(id);
  return { ok: true };
}

/** Delete for good: one invoice from the trash, or the whole trash. */
export async function purgeTrash(id?: string): Promise<{ ok: boolean }> {
  const u = await requireRole();
  if (!u) return { ok: false };
  await ensurePanel();
  await query(`delete from sales where status = 'deleted' and ($1 = '' or id::text = $1)`, [id ?? ""]);
  await logAudit("trash.purged", "sale", id ?? null);
  touched();
  return { ok: true };
}


/** A lab's last invoice (to repeat it on the point of sale) and the items it orders most. */
export async function labHistory(labId: string): Promise<{ last: { saleNo: number; lines: { itemId: string; qty: number; free: boolean; note: string }[] } | null; top: string[] }> {
  const u = await requireRole("sales");
  if (!u || !/^[0-9a-f-]{36}$/i.test(String(labId ?? ""))) return { last: null, top: [] };
  await ensurePanel();
  const s = await queryOne<{ id: string; sale_no: number }>(`select id, sale_no from sales where lab_id = $1 and status = 'done' order by sale_date desc, created_at desc limit 1`, [labId]);
  if (!s) return { last: null, top: [] };
  const lines = await query<{ item_id: string; qty: number; is_free: boolean; note: string | null }>(
    `select item_id, qty, is_free, note from sale_items where sale_id = $1 and item_id is not null order by is_free, item_name`, [s.id]);
  const top = await query<{ item_id: string }>(
    `select si.item_id from sale_items si join sales s on s.id = si.sale_id
      where s.lab_id = $1 and s.status = 'done' and not si.is_free and si.item_id is not null
      group by si.item_id order by sum(si.qty) desc limit 8`, [labId]);
  return { last: { saleNo: s.sale_no, lines: lines.map((l) => ({ itemId: l.item_id, qty: l.qty, free: l.is_free, note: l.note ?? "" })) }, top: top.map((t) => t.item_id) };
}
