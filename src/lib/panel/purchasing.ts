import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";

export const PO_STATUS: Record<string, { label: string; tone: "neutral" | "warn" | "brand" | "danger" | "info" }> = {
  draft: { label: "مسودة", tone: "neutral" },
  sent: { label: "أُرسل للمورّد", tone: "info" },
  partial: { label: "استلام جزئي", tone: "warn" },
  received: { label: "مستلم بالكامل", tone: "brand" },
  cancelled: { label: "ملغى", tone: "danger" },
};

export interface SupplierRow {
  id: string; name: string; phone: string | null; address: string | null; notes: string | null; opening_balance: number; is_active: boolean;
  received: number; paid: number; balance: number; open_pos: number; last_receipt: string | null;
}

const BAL = `
  select s.id, s.name, s.phone, s.address, s.notes, s.opening_balance::float as opening_balance, s.is_active,
         coalesce(r.amount, 0)::float as received, coalesce(p.amount, 0)::float as paid,
         (s.opening_balance + coalesce(r.amount, 0) - coalesce(p.amount, 0))::float as balance,
         coalesce(o.n, 0)::int as open_pos, r.last::text as last_receipt
    from suppliers s
    left join (select supplier_id, sum(qty * unit_cost) amount, max(receipt_date) last from stock_receipts where supplier_id is not null group by 1) r on r.supplier_id = s.id
    left join (select supplier_id, sum(amount) amount from supplier_payments group by 1) p on p.supplier_id = s.id
    left join (select supplier_id, count(*) n from purchase_orders where status in ('draft', 'sent', 'partial') group by 1) o on o.supplier_id = s.id`;

/** The suppliers with what we owe each (opening + received at cost − paid). */
export async function suppliersWithBalance(): Promise<SupplierRow[]> {
  await ensurePanel();
  return query<SupplierRow>(`${BAL} order by s.is_active desc, s.name`);
}
export async function supplierOf(id: string): Promise<SupplierRow | null> {
  await ensurePanel();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return queryOne<SupplierRow>(`${BAL} where s.id = $1`, [id]);
}

export interface StatementLine { date: string; kind: "receipt" | "payment"; ref: string; text: string; debit: number; credit: number; balance: number; id: string; method?: string }
/** A supplier's statement: receipts (we owe more) and payments (we owe less), with the running balance. */
export async function supplierStatement(id: string, opening: number): Promise<StatementLine[]> {
  const [recs, pays] = await Promise.all([
    query<{ id: string; receipt_no: number; receipt_date: string; item_name: string; qty: number; unit_cost: number; ref: string | null; created_at: string }>(
      `select id, receipt_no, receipt_date::text, item_name, qty, unit_cost::float, ref, created_at::text from stock_receipts where supplier_id = $1`, [id]),
    query<{ id: string; payment_no: number; pay_date: string; amount: number; method: string; note: string | null; created_at: string }>(
      `select id, payment_no, pay_date::text, amount::float, method, note, created_at::text from supplier_payments where supplier_id = $1`, [id]),
  ]);
  const rows = [
    ...recs.map((r) => ({ date: r.receipt_date, at: r.created_at, kind: "receipt" as const, ref: `استلام ${r.receipt_no}`, text: `${r.item_name} × ${r.qty}${r.ref ? ` — فاتورة ${r.ref}` : ""}`, debit: Math.round(r.qty * r.unit_cost), credit: 0, id: r.id })),
    ...pays.map((p) => ({ date: p.pay_date, at: p.created_at, kind: "payment" as const, ref: `دفعة ${p.payment_no}`, text: p.note || "دفعة للمورّد", debit: 0, credit: p.amount, id: p.id, method: p.method })),
  ].sort((a, b) => (a.date === b.date ? a.at.localeCompare(b.at) : a.date.localeCompare(b.date)));
  let bal = opening;
  return rows.map(({ at: _at, ...r }) => { bal += r.debit - r.credit; return { ...r, balance: bal }; });
}

export interface PoRow { id: string; po_no: number; supplier_id: string | null; supplier_name: string | null; order_date: string; expected_date: string | null; status: string; notes: string | null; total: number; lines: number; qty: number; received: number }
const PO = `
  select o.id, o.po_no, o.supplier_id, coalesce(s.name, o.supplier_name) as supplier_name, o.order_date::text, o.expected_date::text, o.status, o.notes,
         coalesce(sum(i.qty * i.unit_cost), 0)::float as total, count(i.id)::int as lines,
         coalesce(sum(i.qty), 0)::int as qty, coalesce(sum(least(i.received_qty, i.qty)), 0)::int as received
    from purchase_orders o left join suppliers s on s.id = o.supplier_id left join purchase_order_items i on i.po_id = o.id`;

export async function purchaseOrders(f: { status?: string; supplier?: string } = {}): Promise<PoRow[]> {
  await ensurePanel();
  return query<PoRow>(`${PO} where ($1 = '' or o.status = $1 or ($1 = 'open' and o.status in ('draft', 'sent', 'partial'))) and ($2 = '' or o.supplier_id::text = $2)
    group by o.id, s.name order by o.po_no desc limit 300`, [f.status ?? "", f.supplier ?? ""]);
}
export async function purchaseOrder(id: string) {
  await ensurePanel();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const po = await queryOne<PoRow>(`${PO} where o.id = $1 group by o.id, s.name`, [id]);
  if (!po) return null;
  const [lines, supplier, receipts] = await Promise.all([
    query<{ id: string; item_id: string | null; item_name: string; qty: number; unit_cost: number; received_qty: number; device: string | null; stock: number | null }>(
      `select i.id, i.item_id, i.item_name, i.qty, i.unit_cost::float, i.received_qty, d.name as device, it.quantity as stock
         from purchase_order_items i left join items it on it.id = i.item_id left join devices d on d.id = it.device_id where i.po_id = $1 order by i.item_name`, [id]),
    po.supplier_id ? queryOne<{ phone: string | null; address: string | null }>(`select phone, address from suppliers where id = $1`, [po.supplier_id]) : null,
    query<{ id: string; receipt_no: number; receipt_date: string; item_name: string; qty: number; lot: string | null; expiry: string | null; ref: string | null }>(
      `select r.id, r.receipt_no, r.receipt_date::text, r.item_name, r.qty, l.lot, l.expiry::text, r.ref
         from stock_receipts r join purchase_order_items i on i.id = r.po_item_id left join item_lots l on l.id = r.lot_id where i.po_id = $1 order by r.created_at`, [id]),
  ]);
  return { po, lines, supplier, receipts };
}
