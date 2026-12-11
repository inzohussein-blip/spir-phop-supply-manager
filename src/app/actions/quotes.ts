"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import type { SaleInput } from "@/lib/supply/types";

const round = (v: number) => Math.round(v);
const plusDays = (date: string, days: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/**
 * Save a quotation (new, or `id` while it is open): the invoice's lines and totals, with no stock
 * taken or checked. It stays open until its validity date and turns into an invoice from the point
 * of sale (/pos?quote=).
 */
export async function saveQuote(input: SaleInput & { id?: string; validDays?: number; validUntil?: string; origin?: "desk" | "rep" }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales", "rep");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  // The «مندوب» role only sends new orders, in its own name, at the company's prices.
  const asRep = u.role === "rep";
  if (asRep && input.id) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const lab = await queryOne<{ id: string; name: string }>(`select id, name from labs where id = $1 and (not $2 or coalesce(is_active, true))`, [String(input?.labId ?? ""), asRep]);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  let lines = (Array.isArray(input.lines) ? input.lines : [])
    .map((l) => ({ itemId: String(l.itemId ?? ""), qty: Math.round(Number(l.qty)), price: Math.max(0, Number(l.unitPrice) || 0), pct: Math.min(100, Math.max(0, Number(l.discountPct) || 0)), free: l.isFree === true, note: String(l.note ?? "").trim().slice(0, 200) }))
    .filter((l) => l.itemId && l.qty > 0 && l.qty <= 100000);
  if (asRep && lines.length) {
    // Prices come from the stock (or the lab's special price), never from the rep's phone.
    const priced = await query<{ id: string; price: number; pct: number }>(
      `select i.id, coalesce(lp.price, i.price)::float as price, coalesce(lp.discount_pct, i.discount_pct, 0)::float as pct
         from items i left join lab_prices lp on lp.item_id = i.id and lp.lab_id = $2
        where i.id = any($1) and i.is_active`, [[...new Set(lines.map((l) => l.itemId))], lab.id]);
    const p = new Map(priced.map((x) => [x.id, x]));
    lines = lines.map((l) => ({ ...l, price: p.get(l.itemId)?.price ?? -1, pct: p.get(l.itemId)?.pct ?? 0, free: false }));
    if (lines.some((l) => l.price < 0)) return { ok: false, error: "مادة غير موجودة — حدّث الصفحة" };
  }
  if (!lines.length) return { ok: false, error: "أضف مادة واحدة على الأقل" };
  const items = await query<{ id: string; name: string; device_name: string | null }>(
    `select i.id, i.name, d.name as device_name from items i left join devices d on d.id = i.device_id where i.id = any($1)`, [[...new Set(lines.map((l) => l.itemId))]]);
  const byId = new Map(items.map((i) => [i.id, i]));
  if (lines.some((l) => !byId.has(l.itemId))) return { ok: false, error: "مادة غير موجودة — حدّث الصفحة" };
  let gross = 0, discount = 0, free = 0;
  const rows = lines.map((l) => {
    const g = round(l.qty * l.price), d = l.free ? g : round((g * l.pct) / 100); // free: in the total, off as a discount
    gross += g; discount += d; if (l.free) free += round(l.qty * l.price);
    return { ...l, total: g - d, it: byId.get(l.itemId)! };
  });
  const date = isoDate(input.date, today());
  const valid = isoDate(input.validUntil, plusDays(date, Math.max(1, Math.round(Number(input.validDays) || 15))));
  const notes = String(input.notes ?? "").trim().slice(0, 500) || null;
  // «طلب مندوب»: where the order came from and who took it (a rep's own sign-in names them).
  const origin = asRep || input.origin === "rep" ? "rep" : "desk";
  const rep = asRep ? u.full_name || u.username : String(input.rep ?? "").trim().slice(0, 80) || (origin === "rep" ? u.full_name ?? u.username : "") || null;
  const old = input.id ? await queryOne<{ id: string; status: string }>(`select id, status from quotes where id = $1`, [input.id]) : null;
  if (input.id && (!old || old.status !== "open")) return { ok: false, error: "العرض مغلق — لا يمكن تعديله" };
  const id = await tx(async (c) => {
    let qid = old?.id;
    if (qid) {
      await c.query(`update quotes set lab_id=$2, lab_name=$3, quote_date=$4, valid_until=$5, gross_total=$6, discount_total=$7, free_value=$8, net_total=$9, notes=$10 where id=$1`,
        [qid, lab.id, lab.name, date, valid, gross, discount, free, gross - discount, notes]);
      await c.query(`delete from quote_items where quote_id = $1`, [qid]);
    } else {
      const r = await c.query(`insert into quotes (lab_id, lab_name, quote_date, valid_until, gross_total, discount_total, free_value, net_total, notes, created_by, origin, rep)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`, [lab.id, lab.name, date, valid, gross, discount, free, gross - discount, notes, u.id, origin, rep]);
      qid = String(r.rows[0].id);
    }
    for (const r of rows) {
      await c.query(`insert into quote_items (quote_id, item_id, item_name, device_name, qty, unit_price, discount_pct, is_free, line_total, note) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [qid, r.itemId, r.it.name, r.it.device_name, r.qty, r.price, r.free ? 0 : r.pct, r.free, r.total, r.note || null]);
    }
    return qid;
  });
  await logAudit(old ? "quote.edited" : origin === "rep" ? "quote.rep_order" : "quote.created", "quote", id!, { lab: lab.name, net: gross - discount, ...(rep ? { rep } : {}) });
  revalidatePath("/quotes");
  return { ok: true, id: id! };
}

export async function cancelQuote(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`update quotes set status = 'cancelled' where id = $1 and status = 'open'`, [id]);
  await logAudit("quote.cancelled", "quote", id);
  revalidatePath("/quotes");
  return { ok: true };
}
export async function deleteQuote(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  await query(`delete from quotes where id = $1`, [id]);
  await logAudit("quote.deleted", "quote", id);
  revalidatePath("/quotes");
  return { ok: true };
}
