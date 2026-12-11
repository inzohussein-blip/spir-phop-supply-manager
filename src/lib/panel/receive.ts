import "server-only";
import type { TxConn } from "@/lib/db";
import { isoDate, today } from "@/lib/utils";
import { ensureLot } from "./lots";

export interface ReceiveLine {
  item_id: string; qty: number; unit_cost?: number | null; lot?: string; expiry?: string;
  supplier?: string; supplier_id?: string | null; ref?: string; date?: string; note?: string; po_item_id?: string | null;
}

/**
 * Stock in (inside the caller's transaction): a receipt row, the item's quantity up and its cost
 * the weighted average of what was in stock and what came in, the batch, and the movement. A
 * supplier typed by name is matched to the supplier records (so its statement picks it up).
 */
export async function receiveInTx(c: TxConn, userId: string, v: ReceiveLine): Promise<{ id: string; item_id: string; qty: number; unit: number }> {
  const it = (await c.query(`select id, name, quantity, cost::float as cost from items where id = $1 for update`, [String(v?.item_id ?? "")])).rows[0];
  if (!it) throw new Error("item");
  const qty = Math.round(Number(v.qty) || 0);
  if (qty <= 0) throw new Error("qty");
  const oldCost = Number(it.cost) || 0;
  const unit = v.unit_cost == null || String(v.unit_cost) === "" ? oldCost : Math.max(0, Number(v.unit_cost) || 0);
  const have = Math.max(0, Number(it.quantity) || 0);
  const cost = Math.round((have * oldCost + qty * unit) / (have + qty));
  let supplierId = v.supplier_id ? String(v.supplier_id) : null;
  let supplier = String(v.supplier ?? "").trim().slice(0, 120) || null;
  if (supplierId) {
    const s = (await c.query(`select id, name from suppliers where id = $1`, [supplierId])).rows[0];
    supplierId = s ? String(s.id) : null; if (s) supplier = String(s.name);
  } else if (supplier) {
    const s = (await c.query(`select id, name from suppliers where lower(name) = lower($1)`, [supplier])).rows[0];
    if (s) { supplierId = String(s.id); supplier = String(s.name); }
  }
  const lotId = v.lot ? await ensureLot(c, String(it.id), v.lot, isoDate(v.expiry) || null) : null;
  const r = await c.query(
    `insert into stock_receipts (receipt_date, supplier, supplier_id, ref, item_id, item_name, qty, unit_cost, lot_id, note, po_item_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [isoDate(v.date, today()), supplier, supplierId, String(v.ref ?? "").trim().slice(0, 60) || null, it.id, it.name, qty, unit, lotId,
      String(v.note ?? "").trim().slice(0, 200) || null, v.po_item_id ?? null, userId]);
  const rid = String(r.rows[0].id);
  await c.query(`update items set quantity = quantity + $1, cost = $2 where id = $3`, [qty, cost, it.id]);
  await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by, lot_id, receipt_id) values ($1,$2,'in',$3,$4,$5,$6,$7)`,
    [it.id, qty, unit, `استلام${supplier ? ` — ${supplier.slice(0, 60)}` : ""}`, userId, lotId, rid]);
  return { id: rid, item_id: String(it.id), qty, unit };
}

/** A purchase order line received (or a receipt of it deleted): its received quantity moves by
 *  `delta`, and the order's status follows (partial / received, or back to sent). */
export async function syncPoStatus(c: TxConn, poItemId: string, delta: number): Promise<void> {
  const r = (await c.query(`update purchase_order_items set received_qty = greatest(0, received_qty + $2) where id = $1 returning po_id`, [poItemId, delta])).rows[0];
  if (!r) return;
  const t = (await c.query(`select coalesce(sum(qty), 0)::int as q, coalesce(sum(least(received_qty, qty)), 0)::int as got from purchase_order_items where po_id = $1`, [r.po_id])).rows[0];
  const status = Number(t.got) <= 0 ? "sent" : Number(t.got) >= Number(t.q) ? "received" : "partial";
  await c.query(`update purchase_orders set status = $2 where id = $1 and status <> 'cancelled'`, [r.po_id, status]);
}
