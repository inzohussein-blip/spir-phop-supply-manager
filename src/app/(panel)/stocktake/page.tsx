import Link from "next/link";
import { Card, PageHeader } from "@/components/ui/primitives";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { lastCount, lotsInStock } from "@/lib/panel/stock";
import { CountForm } from "@/components/panel/StockControls";
import { field } from "@/components/ui/Modal";
import { isoDate, today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «الجرد»: count what is on the shelves; the differences become adjustments, with a printed record. */
export default async function StocktakePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  await ensurePanel();
  const sp = await searchParams;
  // What was sold and given free counts from the start of this month unless another start is picked.
  const now = today();
  const from = sp.from === undefined ? `${now.slice(0, 8)}01` : isoDate(sp.from);
  const [items, lots, last, prefs, history, moved] = await Promise.all([
    query<{ id: string; name: string; quantity: number; price: number; device: string | null }>(
      `select i.id, i.name, i.quantity, i.price::float as price, d.name as device
         from items i left join devices d on d.id = i.device_id where i.is_active order by d.name nulls last, i.name`),
    lotsInStock(),
    lastCount(),
    getPanelPrefs(),
    query<{ id: string; count_date: string; lines: number; diff: number }>(
      `select c.id, c.count_date, (select count(*)::int from stock_count_lines l where l.count_id = c.id) as lines,
              (select coalesce(sum(l.diff), 0)::int from stock_count_lines l where l.count_id = c.id) as diff
         from stock_counts c order by c.created_at desc limit 30`),
    query<{ item_id: string; sold: number; free: number }>(
      `select si.item_id, coalesce(sum(si.qty) filter (where not si.is_free), 0)::int as sold, coalesce(sum(si.qty) filter (where si.is_free), 0)::int as free
         from sale_items si join sales s on s.id = si.sale_id
        where s.status = 'done' and si.item_id is not null and ($1 = '' or s.sale_date >= $1::date)
        group by si.item_id`, [from]),
  ]);
  const mv = new Map(moved.map((m) => [m.item_id, m]));
  // An item with batches is counted per batch, and its stock with no batch on a row of its own.
  // The item's device, sale price and what left it in the period go with each of its rows.
  const rows = items.flatMap((i) => {
    const mine = lots.filter((l) => l.item_id === i.id);
    const inLots = mine.reduce((a, l) => a + l.balance, 0);
    const base = { item_id: i.id, label: i.name, device: i.device, price: Number(i.price) || 0, sold: mv.get(i.id)?.sold ?? 0, free: mv.get(i.id)?.free ?? 0 };
    return [
      ...mine.map((l) => ({ ...base, key: `${i.id}:${l.id}`, lot_id: l.id, lot: l.lot, expiry: l.expiry, system: l.balance })),
      ...(mine.length === 0 || i.quantity - inLots !== 0 ? [{ ...base, key: i.id, lot_id: null, lot: mine.length ? "بدون دفعة" : null, expiry: null, system: mine.length ? i.quantity - inLots : i.quantity }] : []),
    ];
  });
  const due = prefs.stocktakeEveryDays > 0 && (!last || last.days >= prefs.stocktakeEveryDays);
  return (
    <div>
      <PageHeader title="الجرد" subtitle={last ? `آخر جرد ${last.date} (قبل ${last.days} يوم)${due ? " — حان موعد الجرد" : ""}` : "لم يُجرَ جرد بعد"} />
      <Card className="mb-4">
        <form className="no-print mb-3 flex flex-wrap items-end gap-2 text-xs text-muted">
          <label>المباع والمجاني منذ<input type="date" name="from" defaultValue={from} className={`mt-1 ${field}`} /></label>
          <button className="rounded-lg border border-line px-3 py-2 text-sm text-ink">عرض</button>
          <Link href="/stocktake?from=" className="px-2 py-2 underline">منذ البداية</Link>
        </form>
        <CountForm rows={rows} />
      </Card>
      <Card>
        <div className="mb-2 font-semibold">سجلات الجرد</div>
        <ul className="flex flex-col gap-1 text-sm" data-testid="count-history">
          {history.length === 0 && <li className="text-muted">لا سجلات</li>}
          {history.map((h) => <li key={h.id}><Link href={`/stocktake/${h.id}`} className="underline">{h.count_date}</Link> · {h.lines} منتج · الفرق {h.diff > 0 ? `+${h.diff}` : h.diff}</li>)}
        </ul>
      </Card>
    </div>
  );
}
