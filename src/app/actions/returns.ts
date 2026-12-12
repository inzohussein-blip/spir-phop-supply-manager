"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { returnableLines, type SaleItem } from "@/lib/panel/returns";
import { takeForLine, giveBackLine } from "@/lib/panel/lots";
import { requestApproval, userLimits } from "@/lib/panel/control";

/** Items given back from a valid invoice: they return to the stock; their value comes off the lab's
 *  balance (credit) or is paid back (cash). A free item is returned at no value. */
export async function createReturn(saleId: string, v: { lines: { id: string; qty: number }[]; refund?: string; date?: string; note?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales", "accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const sale = await queryOne<{ id: string; status: string; lab_id: string | null; lab_name: string; pay: string }>(`select id, status, lab_id, lab_name, pay from sales where id = $1`, [saleId]);
  if (!sale || sale.status !== "done") return { ok: false, error: "لا يمكن الإرجاع من هذه الفاتورة" };
  const lines = await returnableLines(saleId);
  const byId = new Map(lines.map((l) => [l.id, l]));
  const picked = (v.lines ?? []).map((x) => ({ l: byId.get(String(x.id)), qty: Math.round(Number(x.qty) || 0) })).filter((x) => x.l && x.qty > 0) as { l: SaleItem & { left: number }; qty: number }[];
  if (!picked.length) return { ok: false, error: "حدّد كمية مرتجعة" };
  const over = picked.find((x) => x.qty > x.l.left);
  if (over) return { ok: false, error: `أكثر من المتبقي لـ ${over.l.item_name} (${over.l.left})` };
  const rows = picked.map(({ l, qty }) => ({ l, qty, amount: l.is_free ? 0 : Math.round((l.line_total / l.qty) * qty), cost: Math.round(l.unit_cost * qty) }));
  const total = rows.reduce((a, r) => a + r.amount, 0), cost = rows.reduce((a, r) => a + r.cost, 0);
  const refund = v.refund === "cash" || sale.pay !== "credit" ? "cash" : "credit";
  // A user without returns asks the admin.
  if (u.role !== "admin" && !(await userLimits(u.id)).can_return) {
    const no = await requestApproval({ kind: "return", title: `مرتجع من فاتورة ${sale.lab_name} — ${total.toLocaleString("en-US")}`, reason: rows.map((r) => `${r.l.item_name} × ${r.qty}`).join("، "), amount: total, payload: { saleId, v }, userId: u.id, refId: saleId });
    return { ok: false, error: `المرتجع يحتاج موافقة المدير — أُرسل الطلب رقم ${no} إلى «الموافقات»` };
  }
  const id = await tx(async (c) => {
    const r = await c.query(`insert into sale_returns (sale_id, lab_id, lab_name, return_date, refund, total, cost_total, note, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [saleId, sale.lab_id, sale.lab_name, isoDate(v.date, today()), refund, total, cost, String(v.note ?? "").trim().slice(0, 300) || null, u.id]);
    const rid = String(r.rows[0].id);
    for (const x of rows) {
      await c.query(`insert into return_items (return_id, sale_item_id, item_id, item_name, qty, unit_price, amount, unit_cost) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [rid, x.l.id, x.l.item_id, x.l.item_name, x.qty, x.l.unit_price, x.amount, x.l.unit_cost]);
      if (x.l.item_id) {
        await c.query(`update items set quantity = quantity + $1 where id = $2`, [x.qty, x.l.item_id]);
        await giveBackLine(c, { saleItemId: x.l.id, saleId, itemId: x.l.item_id, qty: x.qty, unitCost: x.l.unit_cost, userId: u.id, note: "مرتجع" });
      }
    }
    return rid;
  });
  await logAudit("return.created", "return", id, { sale: saleId, total, refund });
  for (const p of ["/returns", "/debts", "/inventory", "/", `/sales/${saleId}`]) revalidatePath(p);
  return { ok: true, id };
}

/** Undo a return: its items leave the stock again. */
export async function deleteReturn(id: string): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const r = await queryOne<{ sale_id: string }>(`select sale_id from sale_returns where id = $1`, [id]);
  if (!r) return { ok: false, error: "غير موجود" };
  const ok = await tx(async (c) => {
    const items = await c.query(`select sale_item_id, item_id, qty, unit_cost from return_items where return_id = $1 and item_id is not null`, [id]);
    for (const it of items.rows) {
      const upd = await c.query(`update items set quantity = quantity - $1 where id = $2 and quantity >= $1`, [it.qty, it.item_id]);
      if (!upd.rowCount) throw new Error("stock");
      // Back on the invoice line, from the first expiring batches.
      await takeForLine(c, { saleItemId: String(it.sale_item_id), saleId: r.sale_id, itemId: String(it.item_id), qty: Number(it.qty), kind: "sale", unitCost: it.unit_cost as string, userId: u.id, note: "حذف مرتجع" });
    }
    await c.query(`delete from sale_returns where id = $1`, [id]);
    return true;
  }).catch(() => false);
  if (!ok) return { ok: false, error: "منتجات المرتجع لم تعد في المخزن" };
  await logAudit("return.deleted", "return", id);
  for (const p of ["/returns", "/debts", "/inventory", "/", `/sales/${r.sale_id}`]) revalidatePath(p);
  return { ok: true };
}

export interface ReturnCandidate {
  id: string; sale_no: number; lab_name: string; sale_date: string; net_total: number; pay: string;
  lines: { id: string; item_name: string; left: number; is_free: boolean; unit: number }[];
}
/** Valid invoices of a lab (or by number) that still have items to give back — the newest 10. */
export async function findReturnable(term: string): Promise<ReturnCandidate[]> {
  const u = await requireRole("sales", "accountant");
  if (!u) return [];
  await ensurePanel();
  const t = String(term ?? "").trim().replace(/^#/, "").slice(0, 80);
  if (!t) return [];
  const no = /^\d{1,9}$/.test(t) ? Number(t) : -1;
  const sales = await query<{ id: string; sale_no: number; lab_name: string; sale_date: string; net_total: number; pay: string }>(
    `select id, sale_no, lab_name, sale_date::text, net_total::float, pay from sales
      where status = 'done' and (sale_no = $1 or lab_name ilike '%' || $2 || '%')
      order by sale_date desc, created_at desc limit 30`, [no, t.replace(/[%_\\]/g, (c) => "\\" + c)]);
  const out: ReturnCandidate[] = [];
  for (const s of sales) {
    const lines = (await returnableLines(s.id)).filter((l) => l.left > 0);
    if (lines.length) out.push({ ...s, lines: lines.map((l) => ({ id: l.id, item_name: l.item_name, left: l.left, is_free: l.is_free, unit: l.qty ? l.line_total / l.qty : 0 })) });
    if (out.length >= 10) break;
  }
  return out;
}
