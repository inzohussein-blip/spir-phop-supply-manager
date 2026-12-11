import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";
import { today } from "@/lib/utils";

const daysTo = (d: string, from = today()) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface LotRow { id: string; item_id: string; item_name: string; lot: string; expiry: string | null; balance: number; days: number | null }
/** Batches with stock, first expiring first. */
export async function lotsInStock(): Promise<LotRow[]> {
  await ensurePanel();
  const rows = await query<Omit<LotRow, "days">>(
    `select l.id, l.item_id, i.name as item_name, l.lot, l.expiry, coalesce(sum(m.qty), 0)::int as balance
       from item_lots l join items i on i.id = l.item_id left join stock_movements m on m.lot_id = l.id
      group by l.id, i.name
     having coalesce(sum(m.qty), 0) > 0
      order by l.expiry nulls last, i.name`);
  return rows.map((r) => ({ ...r, days: r.expiry ? daysTo(r.expiry) : null }));
}
/** Batches expiring within `days` (or already expired). */
export async function expiringLots(days: number): Promise<LotRow[]> {
  return (await lotsInStock()).filter((l) => l.days != null && l.days <= days);
}

export interface Reorder { id: string; name: string; device: string | null; quantity: number; min: number; sold: number; perDay: number; suggest: number; cost: number }
/**
 * What to order: items at or below their level (min_qty, else 3), or that will not last `cover` days
 * at the rate sold in the last 90 days. The quantity brings the stock to cover those days plus the level.
 */
export async function reorderList(cover: number): Promise<Reorder[]> {
  await ensurePanel();
  const rows = await query<{ id: string; name: string; device: string | null; quantity: number; min_qty: number | null; cost: number; sold: number }>(
    `select i.id, i.name, d.name as device, i.quantity, i.min_qty, i.cost::float,
            coalesce((select sum(si.qty) from sale_items si join sales s on s.id = si.sale_id
                       where si.item_id = i.id and s.status = 'done' and s.sale_date >= current_date - 90), 0)::int as sold
       from items i left join devices d on d.id = i.device_id where i.is_active order by d.name nulls last, i.name`);
  return rows.map((r) => {
    const min = r.min_qty ?? 3, perDay = r.sold / 90;
    const need = Math.ceil(perDay * cover) + min - r.quantity;
    const low = r.quantity <= min || r.quantity < perDay * cover;
    return { id: r.id, name: r.name, device: r.device, quantity: r.quantity, min, sold: r.sold, perDay, suggest: low ? Math.max(need, min - r.quantity, 1) : 0, cost: r.cost };
  }).filter((r) => r.suggest > 0);
}

export async function lastCount(): Promise<{ date: string; days: number } | null> {
  await ensurePanel();
  const r = await queryOne<{ d: string | null }>(`select max(count_date) as d from stock_counts`);
  return r?.d ? { date: r.d, days: -daysTo(r.d) } : null;
}
