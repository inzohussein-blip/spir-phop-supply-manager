"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { getCurrentUser } from "@/lib/auth/current-user";
import { logAudit } from "@/lib/audit";
import { ensurePanel } from "@/lib/panel/schema";
import { requestApproval } from "@/lib/panel/control";
import { labAccounts } from "@/lib/panel/finance";
import { maybeAutoSnapshot } from "@/lib/panel/snapshots";
import { createSale, cancelSale, type SaleInput } from "./sales";
import { createReturn } from "./returns";

type Res = { ok: boolean; error?: string; id?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const refresh = () => { for (const p of ["/approvals", "/sales", "/returns", "/debts", "/inventory", "/"]) revalidatePath(p); };

/** A user (not the admin) asks for an invoice to be cancelled. */
export async function requestCancel(saleId: string, reason: string): Promise<Res> {
  const u = await requireRole("sales", "accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const s = await queryOne<{ id: string; sale_no: number; lab_name: string; net: number; status: string }>(
    `select id, sale_no, lab_name, net_total::float as net, status from sales where id = $1`, [UUID.test(String(saleId)) ? saleId : null]);
  if (!s || s.status !== "done") return { ok: false, error: "لا تُلغى هذه الفاتورة" };
  const no = await requestApproval({ kind: "cancel", title: `إلغاء فاتورة #${s.sale_no} — ${s.lab_name}`, reason: String(reason ?? "").trim().slice(0, 300) || "بلا سبب مكتوب", amount: s.net, payload: { saleId: s.id }, userId: u.id, refId: s.id });
  await logAudit("approval.requested", "sale", s.id, { kind: "cancel", no });
  refresh();
  return { ok: true, id: String(no) };
}

/**
 * The admin decides. Approved, the request runs as it was asked (the invoice is saved, the return
 * made, the invoice cancelled) — in the requester's name — and the result is kept with it.
 */
export async function decideApproval(id: string, approve: boolean): Promise<Res> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "الموافقات للمدير فقط" };
  await ensurePanel();
  const a = await queryOne<{ id: string; approval_no: number; kind: string; payload: Record<string, unknown> | string; requested_by: string | null; status: string }>(
    `select id, approval_no, kind, payload, requested_by, status from approvals where id = $1`, [UUID.test(String(id)) ? id : null]);
  if (!a) return { ok: false, error: "غير موجود" };
  if (a.status !== "pending") return { ok: false, error: "قُرّر من قبل" };
  // Claimed first, so two admins deciding at once run it once.
  const claimed = await query(`update approvals set status = 'approved', decided_by = $2, decided_at = now() where id = $1 and status = 'pending' returning id`, [a.id, u.id]);
  if (!claimed.length) return { ok: false, error: "قُرّر من قبل" };
  if (!approve) {
    await query(`update approvals set status = 'rejected' where id = $1`, [a.id]);
    await logAudit("approval.rejected", "approval", a.id, { no: a.approval_no });
    refresh();
    return { ok: true };
  }
  const p = (typeof a.payload === "string" ? JSON.parse(a.payload) : a.payload) as Record<string, unknown>;
  let r: { ok: boolean; id?: string; error?: string } = { ok: false, error: "نوع غير معروف" };
  if (a.kind === "sale") {
    r = await createSale(p.input as SaleInput);
    if (r.ok && r.id && a.requested_by) await query(`update sales set created_by = $2 where id = $1`, [r.id, a.requested_by]);
  } else if (a.kind === "return") {
    r = await createReturn(String(p.saleId), p.v as Parameters<typeof createReturn>[1]);
    if (r.ok && r.id && a.requested_by) await query(`update sale_returns set created_by = $2 where id = $1`, [r.id, a.requested_by]);
  } else if (a.kind === "cancel") {
    const c = await cancelSale(String(p.saleId));
    r = c.ok ? { ok: true, id: String(p.saleId) } : { ok: false, error: "تعذّر الإلغاء (ربما عليها مرتجع أو أُلغيت)" };
  }
  await query(`update approvals set status = $2, result = $3, ref_id = coalesce($4, ref_id) where id = $1`,
    [a.id, r.ok ? "approved" : "failed", r.ok ? "نُفّذ" : (r.error ?? "تعذّر").slice(0, 300), r.ok && r.id && UUID.test(r.id) ? r.id : null]);
  await logAudit(r.ok ? "approval.approved" : "approval.failed", "approval", a.id, { no: a.approval_no, kind: a.kind });
  refresh();
  return r.ok ? { ok: true, id: r.id } : { ok: false, error: r.error };
}

export interface Notice { key: string; label: string; count: number; href: string; tone: "danger" | "warn" | "info" | "brand" }
/** The bell in the top bar: what needs someone's attention now (by role). */
export async function getNotifications(): Promise<Notice[]> {
  const u = await getCurrentUser();
  if (!u || u.role === "rep") return [];
  await ensurePanel();
  const admin = u.role === "admin", sales = admin || u.role === "sales", fin = admin || u.role === "accountant";
  // The scheduled backup is taken as the panel is used (Settings → «نسخ تلقائي»).
  if (admin) await maybeAutoSnapshot().catch(() => undefined);
  const n = await queryOne<Record<string, number>>(
    `select
       (select count(*)::int from approvals where status = 'pending') as approvals,
       (select count(*)::int from approvals where requested_by = $1 and status <> 'pending' and decided_at > now() - interval '3 days') as mine,
       (select count(*)::int from items where is_active and quantity <= coalesce(min_qty, 3)) as low,
       (select count(*)::int from (select l.id from item_lots l left join stock_movements m on m.lot_id = l.id
          where l.expiry is not null and l.expiry <= current_date + 30 group by l.id having coalesce(sum(m.qty), 0) > 0) x) as expiring,
       (select count(*)::int from deliveries d join sales s on s.id = d.sale_id where s.status = 'done' and (d.status = 'failed' or (d.status in ('prepare', 'shipped') and d.planned_date < current_date))) as deliveries,
       (select count(*)::int from purchase_orders where status in ('sent', 'partial') and expected_date < current_date) as pos,
       (select count(*)::int from unit_tickets where status = 'open') as tickets,
       (select count(*)::int from quotes where status = 'open' and origin = 'rep') as rep_orders`, [u.id]).catch(() => null);
  if (!n) return [];
  // Late credit invoices, counted the way «الديون والتحصيل» counts them (payments to the oldest first).
  n.overdue = (await labAccounts().catch(() => [])).reduce((a, l) => a + l.credits.filter((c) => c.late).length, 0);
  const out: Notice[] = [];
  const add = (ok: boolean, key: string, label: string, href: string, tone: Notice["tone"]) => { if (ok && n[key] > 0) out.push({ key, label, count: n[key], href, tone }); };
  add(admin, "approvals", "طلبات بانتظار موافقتك", "/approvals", "danger");
  add(!admin, "mine", "قُرّر في طلباتك", "/approvals", "info");
  add(sales, "rep_orders", "طلبات مندوبين جديدة", "/quotes", "info");
  add(fin || sales, "overdue", "فواتير آجلة متأخرة", "/debts", "danger");
  add(sales, "deliveries", "توصيل متأخر أو متعذّر", "/deliveries", "warn");
  add(sales, "low", "منتجات عند حدّها الأدنى", "/reorder", "warn");
  add(sales, "expiring", "دفعات تنتهي خلال 30 يوماً", "/receiving", "warn");
  add(sales, "pos", "أوامر شراء متأخرة", "/purchase-orders", "warn");
  add(sales, "tickets", "بلاغات أعطال مفتوحة", "/service", "info");
  return out;
}
