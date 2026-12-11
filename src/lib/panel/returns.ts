import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";

export type SaleItem = { id: string; item_id: string | null; item_name: string; qty: number; unit_price: number; discount_pct: number; is_free: boolean; line_total: number; unit_cost: number };

/** What is left to return of each line of an invoice (sold less already returned). */
export async function returnableLines(saleId: string): Promise<(SaleItem & { left: number })[]> {
  await ensurePanel();
  const lines = await query<SaleItem>(
    `select id, item_id, item_name, qty, unit_price::float, discount_pct::float, is_free, line_total::float, unit_cost::float from sale_items where sale_id = $1 order by is_free, item_name`, [saleId]);
  const back = await query<{ sale_item_id: string; qty: number }>(
    `select ri.sale_item_id, sum(ri.qty)::int as qty from return_items ri join sale_returns r on r.id = ri.return_id where r.sale_id = $1 group by ri.sale_item_id`, [saleId]);
  const done = new Map(back.map((b) => [b.sale_item_id, b.qty]));
  return lines.map((l) => ({ ...l, left: l.qty - (done.get(l.id) ?? 0) }));
}

