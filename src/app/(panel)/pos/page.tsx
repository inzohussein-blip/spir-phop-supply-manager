import { query, queryOne } from "@/lib/db";
import { PageHeader } from "@/components/ui/primitives";
import { AdminPos } from "@/components/pos/AdminPos";
import type { PosEdit, PosFromQuote, PosItem, PosLab, LabPriceMap, PosPromo } from "@/components/pos/PosTerminal";
import { today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";

export const dynamic = "force-dynamic";

export default async function PosPage({ searchParams }: { searchParams: Promise<{ lab?: string; edit?: string; quote?: string; new?: string }> }) {
  const { lab, edit: editId, quote: quoteId, new: startNew } = await searchParams;
  await ensurePanel();
  const labs = await query<PosLab>(`select id, name, phone, city, is_active from labs order by is_active desc, name`);
  const items = await query<PosItem>(
    `select i.id, i.name, i.price::float, i.discount_pct::float, i.quantity, i.unit, d.name as device_name, i.cost::float as cost
       from items i left join devices d on d.id = i.device_id
      where i.is_active
      order by d.name nulls last, i.name`
  );
  // ?edit=<invoice>: a valid invoice opens with its lines; what it holds counts as available again.
  let edit: PosEdit | null = null;
  if (editId && /^[0-9a-f-]{36}$/i.test(editId)) {
    const s = await queryOne<{ id: string; sale_no: number; lab_id: string; sale_date: string; notes: string | null; pay: string; due_date: string | null; status: string; rep: string | null }>(
      `select id, sale_no, lab_id, sale_date, notes, pay, due_date, status, rep from sales where id = $1`, [editId]);
    if (s && s.status === "done") {
      const lines = await query<{ item_id: string; qty: number; unit_price: number; discount_pct: number; is_free: boolean; note: string | null }>(
        `select item_id, qty, unit_price::float, discount_pct::float, is_free, note from sale_items where sale_id = $1 and item_id is not null order by is_free, item_name`, [s.id]);
      const held = new Map<string, number>();
      for (const l of lines) held.set(l.item_id, (held.get(l.item_id) ?? 0) + l.qty);
      for (const it of items) it.quantity += held.get(it.id) ?? 0;
      edit = {
        id: s.id, saleNo: s.sale_no, labId: s.lab_id, date: s.sale_date, notes: s.notes ?? "", pay: s.pay === "credit" ? "credit" : "cash", due: s.due_date ?? "", rep: s.rep ?? "",
        lines: lines.map((l) => ({ itemId: l.item_id, qty: l.qty, price: l.unit_price, pct: l.discount_pct, free: l.is_free, note: l.note ?? "" })),
      };
    }
  }
  // ?quote=<open quotation>: its lines, to be saved as an invoice (the quotation then closes).
  let fromQuote: PosFromQuote | null = null;
  if (!edit && quoteId && /^[0-9a-f-]{36}$/i.test(quoteId)) {
    const q = await queryOne<{ id: string; quote_no: number; lab_id: string | null; notes: string | null; status: string }>(`select id, quote_no, lab_id, notes, status from quotes where id = $1`, [quoteId]);
    if (q && q.status === "open" && q.lab_id) {
      const lines = await query<{ item_id: string; qty: number; unit_price: number; discount_pct: number; is_free: boolean; note: string | null }>(
        `select item_id, qty, unit_price::float, discount_pct::float, is_free, note from quote_items where quote_id = $1 and item_id is not null order by is_free, item_name`, [q.id]);
      fromQuote = { id: q.id, quoteNo: q.quote_no, labId: q.lab_id, notes: q.notes ?? "", lines: lines.map((l) => ({ itemId: l.item_id, qty: l.qty, price: l.unit_price, pct: l.discount_pct, free: l.is_free, note: l.note ?? "" })) };
    }
  }
  const labPrices: LabPriceMap = {};
  for (const r of await query<{ lab_id: string; item_id: string; price: number | null; discount_pct: number | null }>(`select lab_id, item_id, price::float, discount_pct::float from lab_prices`)) {
    (labPrices[r.lab_id] ??= {})[r.item_id] = { price: r.price, pct: r.discount_pct };
  }
  const promos = await query<PosPromo>(
    `select p.item_id, d.name as device_name, p.buy, p.free from promos p left join devices d on d.id = p.device_id
      where p.active and (p.date_from is null or p.date_from <= current_date) and (p.date_to is null or p.date_to >= current_date)`);
  const prefs = await getPanelPrefs();
  return (
    <div>
      <PageHeader
        title={edit ? `تعديل الفاتورة ${edit.saleNo}` : fromQuote ? `تحويل عرض السعر ${fromQuote.quoteNo} إلى فاتورة` : "محطة البيع المباشر"}
        subtitle={edit ? "غيّر المنتجات أو الكميات أو الأسعار ثم احفظ — المخزن يُعدَّل بالفرق" : "اختر الزبون ثم المنتجات، حدّد الكمية والسعر — والمنتجات المجانية (Free) تُخصم من المخزن بقيمة صفر، ويمكن البيع نقداً أو آجلاً"}
      />
      <AdminPos key={edit?.id ?? fromQuote?.id ?? startNew ?? "new"} labs={labs} items={items} initialLab={lab ?? ""} defaultDate={today()} edit={edit} creditDays={prefs.creditDays}
        fromQuote={fromQuote} labPrices={labPrices} promos={promos} startAsQuote={startNew === "quote"} reps={prefs.reps} belowCostPolicy={prefs.belowCostPolicy} warnExpired={prefs.warnExpiredSale} />
    </div>
  );
}
