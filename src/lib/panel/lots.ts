import "server-only";
import type { TxConn } from "@/lib/db";

/**
 * Batches in the admin panel, the way the sales station keeps them: a batch's balance is the sum of
 * its stock movements; a sale takes from the batches that expire first (FEFO), then from stock with
 * no batch; what goes back (cancel, delete, edit, return) goes back to the batches it came from.
 */

/** Batches of these items with stock, first expiring first (no expiry last). */
async function freeLots(c: TxConn, itemId: string): Promise<{ id: string; left: number }[]> {
  const r = await c.query(
    `select l.id, coalesce(sum(m.qty), 0)::int as left
       from item_lots l left join stock_movements m on m.lot_id = l.id
      where l.item_id = $1
      group by l.id, l.expiry, l.created_at
     having coalesce(sum(m.qty), 0) > 0
      order by l.expiry nulls last, l.created_at`, [itemId]);
  return r.rows.map((x) => ({ id: String(x.id), left: Number(x.left) }));
}

/** Take `qty` of an item for an invoice line: movements per batch (first expiring first), the rest
 *  with no batch; the batches used are written against the line. The item's quantity is the caller's. */
export async function takeForLine(c: TxConn, v: { saleItemId: string; saleId: string; itemId: string; qty: number; kind: "sale" | "free"; unitCost: number | string; userId: string; note?: string | null }) {
  let left = v.qty;
  for (const lot of await freeLots(c, v.itemId)) {
    if (left <= 0) break;
    const take = Math.min(left, lot.left);
    await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, sale_id, note, created_by, lot_id) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [v.itemId, -take, v.kind, v.unitCost, v.saleId, v.note ?? null, v.userId, lot.id]);
    await c.query(`insert into sale_item_lots (sale_item_id, lot_id, qty) values ($1,$2,$3)
      on conflict (sale_item_id, lot_id) do update set qty = sale_item_lots.qty + excluded.qty`, [v.saleItemId, lot.id, take]);
    left -= take;
  }
  if (left > 0) {
    await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, sale_id, note, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
      [v.itemId, -left, v.kind, v.unitCost, v.saleId, v.note ?? null, v.userId]);
  }
}

/** Put back `qty` of an invoice line: to the batches it came from first, the rest with no batch.
 *  `consume`: the batches given back are taken off the line (a return), otherwise all are released. */
export async function giveBackLine(c: TxConn, v: { saleItemId: string; saleId: string; itemId: string; qty: number; unitCost: number | string; userId: string; note: string; kind?: "return" | "adjust" }) {
  let left = v.qty;
  const lots = await c.query(`select lot_id, qty from sale_item_lots where sale_item_id = $1 order by qty desc`, [v.saleItemId]);
  for (const l of lots.rows) {
    if (left <= 0) break;
    const back = Math.min(left, Number(l.qty));
    await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, sale_id, note, created_by, lot_id) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [v.itemId, back, v.kind ?? "return", v.unitCost, v.saleId, v.note, v.userId, l.lot_id]);
    if (back >= Number(l.qty)) await c.query(`delete from sale_item_lots where sale_item_id = $1 and lot_id = $2`, [v.saleItemId, l.lot_id]);
    else await c.query(`update sale_item_lots set qty = qty - $3 where sale_item_id = $1 and lot_id = $2`, [v.saleItemId, l.lot_id, back]);
    left -= back;
  }
  if (left > 0) {
    await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, sale_id, note, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
      [v.itemId, left, v.kind ?? "return", v.unitCost, v.saleId, v.note, v.userId]);
  }
}

/** The batch with this number for an item (made when new; its expiry updated when given). */
export async function ensureLot(c: TxConn, itemId: string, lot: string, expiry: string | null): Promise<string | null> {
  const name = lot.trim().slice(0, 60);
  if (!name) return null;
  const r = await c.query(
    `insert into item_lots (item_id, lot, expiry) values ($1,$2,$3)
     on conflict (item_id, lot) do update set expiry = coalesce(excluded.expiry, item_lots.expiry) returning id`, [itemId, name, expiry]);
  return String(r.rows[0].id);
}
