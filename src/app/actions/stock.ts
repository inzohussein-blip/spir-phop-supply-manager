"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { receiveInTx, syncPoStatus, type ReceiveLine } from "@/lib/panel/receive";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { snapshot, recordEdit } from "@/lib/panel/history";

function touched() { for (const p of ["/receiving", "/suppliers", "/purchase-orders", "/stock-value", "/inventory", "/pos", "/stocktake", "/reorder", "/today", "/"]) revalidatePath(p); }

/**
 * Stock received from a supplier: into the item's stock (and its batch, with the expiry), its cost
 * becoming the weighted average of what was in stock and what came in.
 */
export async function receiveStock(v: ReceiveLine & { sale_price?: number | null }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  if (!(Math.round(Number(v?.qty) || 0) > 0)) return { ok: false, error: "أدخل كمية صحيحة" };
  // The sale price set with the receipt (optional): checked against the purchase price (Settings).
  const sale = v.sale_price == null || String(v.sale_price) === "" ? null : Math.round(Number(v.sale_price) || 0);
  const unitIn = v.unit_cost == null || String(v.unit_cost) === "" ? null : Number(v.unit_cost);
  if (sale != null && sale > 0 && unitIn != null && sale < unitIn && (await getPanelPrefs()).belowCostPolicy === "block")
    return { ok: false, error: "سعر البيع أقل من سعر الشراء — عدّله أو غيّر هذا من الإعدادات" };
  const r = await tx((c) => receiveInTx(c, u.id, { ...v, po_item_id: null })).catch((e: Error) => e);
  if (r instanceof Error) return { ok: false, error: r.message === "item" ? "اختر المادة" : "أدخل كمية صحيحة" };
  if (sale != null && sale > 0) {
    const before = await snapshot("item", r.item_id);
    const changed = await query(`update items set price = $2 where id = $1 and price <> $2 returning id`, [r.item_id, sale]);
    if (changed.length) await recordEdit("item", r.item_id, before, u.id);
  }
  await logAudit("stock.received", "item", r.item_id, { qty: r.qty, unit: r.unit, lot: v.lot ?? null, sale_price: sale });
  touched();
  return { ok: true, id: r.id };
}

/** Delete a receipt: its quantity leaves the stock (and its batch) again. */
export async function deleteReceipt(id: string): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const r = await queryOne<{ item_id: string | null; qty: number; unit_cost: number; lot_id: string | null; po_item_id: string | null }>(`select item_id, qty, unit_cost::float, lot_id, po_item_id from stock_receipts where id = $1`, [id]);
  if (!r) return { ok: false, error: "غير موجود" };
  const ok = await tx(async (c) => {
    if (r.item_id) {
      const upd = await c.query(`update items set quantity = quantity - $1 where id = $2 and quantity >= $1`, [r.qty, r.item_id]);
      if (!upd.rowCount) throw new Error("stock");
      await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by, lot_id, receipt_id) values ($1,$2,'adjust',$3,'حذف استلام',$4,$5,$6)`,
        [r.item_id, -r.qty, r.unit_cost, u.id, r.lot_id, id]);
    }
    await c.query(`delete from stock_receipts where id = $1`, [id]);
    if (r.po_item_id) await syncPoStatus(c, r.po_item_id, -r.qty);
    return true;
  }).catch(() => false);
  if (!ok) return { ok: false, error: "الكمية المستلمة لم تعد كلها في المخزن" };
  await logAudit("stock.receipt_deleted", "item", r.item_id, { qty: r.qty });
  touched();
  return { ok: true };
}

/** Write off a batch's stock («إتلاف» — expired or spoiled): all of it, or `qty`, with the reason. */
export async function disposeLot(lotId: string, qty: number | null, reason: string): Promise<{ ok: boolean; n?: number; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const n = await tx(async (c) => {
    const lot = (await c.query(`select l.id, l.lot, l.item_id, i.cost from item_lots l join items i on i.id = l.item_id where l.id = $1 for update`, [lotId])).rows[0];
    if (!lot) throw new Error("lot");
    const have = Number((await c.query(`select coalesce(sum(qty), 0)::int as n from stock_movements where lot_id = $1`, [lotId])).rows[0].n);
    const take = Math.min(have, qty == null ? have : Math.max(0, Math.round(Number(qty) || 0)));
    if (take <= 0) return 0;
    await c.query(`update items set quantity = quantity - $1 where id = $2`, [take, lot.item_id]);
    await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by, lot_id) values ($1,$2,'adjust',$3,$4,$5,$6)`,
      [lot.item_id, -take, lot.cost, `إتلاف — ${String(reason ?? "").trim().slice(0, 120) || "منتهي الصلاحية"} (لوت ${lot.lot})`, u.id, lotId]);
    return take;
  }).catch(() => -1);
  if (n < 0) return { ok: false, error: "الدفعة غير موجودة" };
  await logAudit("stock.disposed", "lot", lotId, { qty: n, reason });
  touched();
  return { ok: true, n };
}

/** The expired batches a sale would take from (first expiring first), to ask before saving. */
export async function expiredTakes(lines: { itemId: string; qty: number }[]): Promise<{ item: string; lot: string; expiry: string; qty: number }[]> {
  if (!(await requireRole("sales"))) return [];
  await ensurePanel();
  const need = new Map<string, number>();
  for (const l of lines ?? []) need.set(String(l.itemId), (need.get(String(l.itemId)) ?? 0) + Math.max(0, Math.round(Number(l.qty) || 0)));
  const out: { item: string; lot: string; expiry: string; qty: number }[] = [];
  const now = today();
  for (const [itemId, qty] of need) {
    let left = qty;
    const lots = await query<{ lot: string; expiry: string | null; left: number; name: string }>(
      `select l.lot, l.expiry, coalesce(sum(m.qty), 0)::int as left, i.name from item_lots l join items i on i.id = l.item_id left join stock_movements m on m.lot_id = l.id
        where l.item_id = $1 group by l.id, l.expiry, l.created_at, i.name having coalesce(sum(m.qty), 0) > 0 order by l.expiry nulls last, l.created_at`, [itemId]);
    for (const l of lots) {
      if (left <= 0) break;
      const take = Math.min(left, l.left);
      if (l.expiry && l.expiry < now) out.push({ item: l.name, lot: l.lot, expiry: l.expiry, qty: take });
      left -= take;
    }
  }
  return out;
}

/** The level at which an item needs ordering (empty: the default 3). */
export async function setMinQty(itemId: string, min: number | null): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`update items set min_qty = $2 where id = $1`, [itemId, min == null || String(min) === "" ? null : Math.max(0, Math.round(Number(min) || 0))]);
  touched();
  return { ok: true };
}

/**
 * A stocktake: each counted item (or batch) is compared with the system; the difference is written
 * as an adjustment, and the count kept with its record.
 */
export async function saveCount(v: { date?: string; note?: string; lines: { item_id: string; lot_id?: string | null; counted: number }[] }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const lines = (v.lines ?? []).filter((l) => l.item_id && String(l.counted) !== "" && Number.isFinite(Number(l.counted)) && Number(l.counted) >= 0);
  if (!lines.length) return { ok: false, error: "أدخل الكمية المعدودة لمادة واحدة على الأقل" };
  const id = await tx(async (c) => {
    const r = await c.query(`insert into stock_counts (count_date, note, created_by) values ($1,$2,$3) returning id`, [isoDate(v.date, today()), String(v.note ?? "").trim().slice(0, 300) || null, u.id]);
    const cid = String(r.rows[0].id);
    for (const l of lines) {
      const it = (await c.query(`select id, name, quantity, cost from items where id = $1`, [l.item_id])).rows[0];
      if (!it) continue;
      const lot = l.lot_id ? (await c.query(`select id, lot from item_lots where id = $1 and item_id = $2`, [l.lot_id, l.item_id])).rows[0] : null;
      const system = lot
        ? Number((await c.query(`select coalesce(sum(qty), 0)::int as n from stock_movements where lot_id = $1`, [lot.id])).rows[0].n)
        : Number(it.quantity);
      const counted = Math.round(Number(l.counted));
      const diff = counted - system;
      await c.query(`insert into stock_count_lines (count_id, item_id, item_name, lot_id, lot, system, counted, diff, value) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [cid, it.id, it.name, lot?.id ?? null, lot?.lot ?? null, system, counted, diff, Math.round(diff * Number(it.cost))]);
      if (diff) {
        await c.query(`update items set quantity = quantity + $1 where id = $2`, [diff, it.id]);
        await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by, lot_id, count_id) values ($1,$2,'adjust',$3,'جرد',$4,$5,$6)`,
          [it.id, diff, it.cost, u.id, lot?.id ?? null, cid]);
      }
    }
    return cid;
  });
  await logAudit("stock.count", "stock", id, { lines: lines.length });
  touched();
  return { ok: true, id };
}
