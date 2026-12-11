"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { receiveInTx, syncPoStatus } from "@/lib/panel/receive";
import { recordEdit, snapshot } from "@/lib/panel/history";

type Res = { ok: boolean; error?: string; id?: string };
const METHODS = ["cash", "transfer", "cheque"];
const UUID = /^[0-9a-f-]{36}$/i;
const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const refresh = () => { for (const p of ["/suppliers", "/purchase-orders", "/receiving", "/inventory", "/reorder", "/cashbox", "/stock-value"]) revalidatePath(p); };

/** A supplier (name, phone, address, what we owed it before the panel). */
export async function saveSupplier(v: { id?: string; name: string; phone?: string; address?: string; notes?: string; opening_balance?: number | string }): Promise<Res> {
  const u = await requireRole("sales", "accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const name = String(v?.name ?? "").trim().slice(0, 120);
  if (!name) return { ok: false, error: "اكتب اسم المورّد" };
  const clash = await queryOne<{ id: string }>(`select id from suppliers where lower(name) = lower($1)`, [name]);
  if (clash && clash.id !== v.id) return { ok: false, error: "يوجد مورّد بهذا الاسم" };
  const opening = Math.round(Number(String(v?.opening_balance ?? "0").replace(/,/g, "")) || 0);
  const vals = [name, txt(v.phone, 40), txt(v.address, 200), txt(v.notes, 300), opening];
  let id = v.id && UUID.test(v.id) ? v.id : "";
  if (id) {
    const before = await snapshot("supplier", id).catch(() => null);
    const r = await query(`update suppliers set name = $1, phone = $2, address = $3, notes = $4, opening_balance = $5 where id = $6 returning id`, [...vals, id]);
    if (!r.length) return { ok: false, error: "غير موجود" };
    // Receipts typed with the old name follow the supplier's name.
    await query(`update stock_receipts set supplier = $1 where supplier_id = $2`, [name, id]);
    await recordEdit("supplier", id, before, u.id).catch(() => undefined);
  } else {
    id = (await queryOne<{ id: string }>(`insert into suppliers (name, phone, address, notes, opening_balance) values ($1,$2,$3,$4,$5) returning id`, vals))!.id;
    // Earlier receipts typed with this name join its statement.
    await query(`update stock_receipts set supplier_id = $1 where supplier_id is null and lower(supplier) = lower($2)`, [id, name]);
  }
  await logAudit(v.id ? "supplier.updated" : "supplier.created", "supplier", id, { name, opening });
  refresh();
  return { ok: true, id };
}

export async function setSupplierActive(id: string, active: boolean): Promise<Res> {
  if (!(await requireRole("sales", "accountant"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  await query(`update suppliers set is_active = $2 where id = $1`, [String(id), !!active]);
  refresh();
  return { ok: true };
}

/** A payment to a supplier: off what we owe it; paid in cash, it leaves the daily cash box. */
export async function addSupplierPayment(v: { supplier_id: string; amount: number | string; method?: string; date?: string; note?: string }): Promise<Res> {
  const u = await requireRole("accountant");
  if (!u) return { ok: false, error: "دفعات المورّدين للمحاسب أو المدير" };
  await ensurePanel();
  const s = await queryOne<{ id: string; name: string }>(`select id, name from suppliers where id = $1`, [UUID.test(String(v?.supplier_id)) ? v.supplier_id : null]);
  if (!s) return { ok: false, error: "اختر المورّد" };
  const amount = Math.round(Number(String(v?.amount ?? "").replace(/,/g, "")) || 0);
  if (amount <= 0) return { ok: false, error: "أدخل مبلغاً صحيحاً" };
  const day = isoDate(v?.date, today());
  const method = METHODS.includes(String(v?.method)) ? String(v.method) : "cash";
  if (await queryOne(`select 1 from cash_closings where day = $1`, [day])) return { ok: false, error: "صندوق هذا اليوم مغلق — أعد فتحه أولاً" };
  const r = await queryOne<{ id: string }>(`insert into supplier_payments (supplier_id, pay_date, amount, method, note, created_by) values ($1,$2,$3,$4,$5,$6) returning id`,
    [s.id, day, amount, method, txt(v.note, 200), u.id]);
  await logAudit("supplier.paid", "supplier", s.id, { amount, method, day });
  refresh(); revalidatePath(`/suppliers/${s.id}`);
  return { ok: true, id: r?.id };
}

export async function deleteSupplierPayment(id: string): Promise<Res> {
  const u = await requireRole("accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const p = await queryOne<{ supplier_id: string; pay_date: string; amount: number }>(`select supplier_id, pay_date::text, amount::float from supplier_payments where id = $1`, [String(id)]);
  if (!p) return { ok: false };
  if (await queryOne(`select 1 from cash_closings where day = $1`, [p.pay_date])) return { ok: false, error: "صندوق ذلك اليوم مغلق — أعد فتحه أولاً" };
  await query(`delete from supplier_payments where id = $1`, [String(id)]);
  await logAudit("supplier.payment_deleted", "supplier", p.supplier_id, { amount: p.amount });
  refresh();
  return { ok: true };
}

/** A purchase order (new, or a draft edited): the supplier, the expected date and the lines. */
export async function savePurchaseOrder(v: { id?: string; supplier_id?: string | null; expected_date?: string; notes?: string; lines: { item_id: string; qty: number | string; unit_cost?: number | string | null }[] }): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const sup = v?.supplier_id && UUID.test(v.supplier_id) ? await queryOne<{ id: string; name: string }>(`select id, name from suppliers where id = $1`, [v.supplier_id]) : null;
  const want = (Array.isArray(v?.lines) ? v.lines : []).map((l) => ({ item_id: String(l?.item_id ?? ""), qty: Math.round(Number(l?.qty) || 0), unit_cost: l?.unit_cost }))
    .filter((l) => UUID.test(l.item_id) && l.qty > 0);
  if (!want.length) return { ok: false, error: "أضف مادة واحدة على الأقل" };
  const items = await query<{ id: string; name: string; cost: number }>(`select id, name, cost::float from items where id = any($1::uuid[])`, [want.map((l) => l.item_id)]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines = want.filter((l) => byId.has(l.item_id)).map((l) => {
    const it = byId.get(l.item_id)!;
    const c = l.unit_cost == null || String(l.unit_cost) === "" ? it.cost : Math.max(0, Number(String(l.unit_cost).replace(/,/g, "")) || 0);
    return { item_id: it.id, item_name: it.name, qty: l.qty, unit_cost: c };
  });
  if (v.id) {
    const cur = await queryOne<{ status: string }>(`select status from purchase_orders where id = $1`, [UUID.test(v.id) ? v.id : null]);
    if (!cur) return { ok: false, error: "غير موجود" };
    if (cur.status !== "draft") return { ok: false, error: "يُعدَّل الأمر وهو مسودة فقط" };
  }
  const id = await tx(async (c) => {
    let poId = v.id ?? "";
    const head = [sup?.id ?? null, sup?.name ?? null, isoDate(v.expected_date) || null, txt(v.notes, 300)];
    if (poId) {
      await c.query(`update purchase_orders set supplier_id = $1, supplier_name = $2, expected_date = $3, notes = $4 where id = $5`, [...head, poId]);
      await c.query(`delete from purchase_order_items where po_id = $1`, [poId]);
    } else {
      poId = String((await c.query(`insert into purchase_orders (supplier_id, supplier_name, expected_date, notes, created_by) values ($1,$2,$3,$4,$5) returning id`, [...head, u.id])).rows[0].id);
    }
    for (const l of lines) await c.query(`insert into purchase_order_items (po_id, item_id, item_name, qty, unit_cost) values ($1,$2,$3,$4,$5)`, [poId, l.item_id, l.item_name, l.qty, l.unit_cost]);
    return poId;
  });
  await logAudit(v.id ? "po.updated" : "po.created", "purchase_order", id, { lines: lines.length, supplier: sup?.name ?? null });
  refresh();
  return { ok: true, id };
}

/** Send (the order goes to the supplier), back to draft, or cancel (what was received stays). */
export async function setPurchaseOrderStatus(id: string, status: "sent" | "draft" | "cancelled"): Promise<Res> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const po = await queryOne<{ status: string; got: number }>(
    `select o.status, coalesce((select sum(received_qty) from purchase_order_items where po_id = o.id), 0)::int as got from purchase_orders o where o.id = $1`, [UUID.test(id) ? id : null]);
  if (!po) return { ok: false, error: "غير موجود" };
  if (status === "sent" && po.status !== "draft") return { ok: false, error: "أُرسل من قبل" };
  if (status === "draft" && (po.status !== "sent" || po.got > 0)) return { ok: false, error: "لا يعود مسودة بعد الاستلام" };
  if (status === "cancelled" && (po.status === "received" || po.status === "cancelled")) return { ok: false, error: "لا يُلغى" };
  if (!["sent", "draft", "cancelled"].includes(status)) return { ok: false };
  await query(`update purchase_orders set status = $2 where id = $1`, [id, status]);
  await logAudit(`po.${status}`, "purchase_order", id, {});
  refresh();
  return { ok: true };
}

/** Receive an order's lines (in full or in part) into stock, with batch and expiry. */
export async function receivePurchaseOrder(v: { po_id: string; date?: string; ref?: string; lines: { po_item_id: string; qty: number | string; unit_cost?: number | string | null; lot?: string; expiry?: string }[] }): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const po = await queryOne<{ id: string; status: string; supplier_id: string | null; supplier_name: string | null; po_no: number }>(
    `select id, status, supplier_id, supplier_name, po_no from purchase_orders where id = $1`, [UUID.test(String(v?.po_id)) ? v.po_id : null]);
  if (!po) return { ok: false, error: "غير موجود" };
  if (po.status === "cancelled" || po.status === "received") return { ok: false, error: po.status === "cancelled" ? "الأمر ملغى" : "استُلم بالكامل" };
  const lines = await query<{ id: string; item_id: string | null; item_name: string; qty: number; received_qty: number; unit_cost: number }>(
    `select id, item_id, item_name, qty, received_qty, unit_cost::float from purchase_order_items where po_id = $1`, [po.id]);
  const byId = new Map(lines.map((l) => [l.id, l]));
  const take = (Array.isArray(v.lines) ? v.lines : []).map((l) => ({ ...l, qty: Math.round(Number(l?.qty) || 0) })).filter((l) => l.qty > 0 && byId.has(String(l.po_item_id)));
  if (!take.length) return { ok: false, error: "أدخل الكمية المستلمة" };
  for (const l of take) {
    const line = byId.get(String(l.po_item_id))!;
    if (!line.item_id) return { ok: false, error: `${line.item_name}: المادة لم تعد في المخزن` };
    if (l.qty > line.qty - line.received_qty) return { ok: false, error: `${line.item_name}: أكثر من المتبقي (${line.qty - line.received_qty})` };
  }
  await tx(async (c) => {
    for (const l of take) {
      const line = byId.get(String(l.po_item_id))!;
      await receiveInTx(c, u.id, {
        item_id: line.item_id!, qty: l.qty, unit_cost: l.unit_cost == null || String(l.unit_cost) === "" ? line.unit_cost : Number(l.unit_cost),
        lot: l.lot, expiry: l.expiry, supplier: po.supplier_name ?? undefined, supplier_id: po.supplier_id, ref: v.ref || `PO-${po.po_no}`, date: v.date, po_item_id: line.id,
      });
      await syncPoStatus(c, line.id, l.qty);
    }
  });
  await logAudit("po.received", "purchase_order", po.id, { lines: take.length, qty: take.reduce((a, l) => a + l.qty, 0) });
  refresh(); revalidatePath(`/purchase-orders/${po.id}`);
  for (const p of ["/pos", "/stocktake", "/today", "/"]) revalidatePath(p);
  return { ok: true };
}
