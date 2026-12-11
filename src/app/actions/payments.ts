"use server";

import { revalidatePath } from "next/cache";
import { queryOne, query } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";

const METHODS = ["cash", "transfer", "cheque"] as const;
function touched(labId?: string) {
  for (const p of ["/debts", "/sales", "/"]) revalidatePath(p);
  if (labId) revalidatePath(`/statement/${labId}`);
}

/** A payment from a lab (سند قبض). With `sale_id` it goes to that invoice first. */
export async function addPayment(v: { lab_id: string; amount: number; date?: string; method?: string; note?: string; sale_id?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales", "accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const lab = await queryOne<{ id: string; name: string }>(`select id, name from labs where id = $1`, [String(v?.lab_id ?? "")]);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const amount = Math.round(Number(v.amount) || 0);
  if (amount <= 0) return { ok: false, error: "أدخل مبلغاً صحيحاً" };
  const method = (METHODS as readonly string[]).includes(String(v.method)) ? String(v.method) : "cash";
  const sale = v.sale_id ? await queryOne<{ id: string }>(`select id from sales where id = $1 and lab_id = $2`, [v.sale_id, lab.id]) : null;
  const r = await queryOne<{ id: string }>(
    `insert into payments (lab_id, lab_name, pay_date, amount, method, note, sale_id, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [lab.id, lab.name, isoDate(v.date, today()), amount, method, String(v.note ?? "").trim().slice(0, 300) || null, sale?.id ?? null, u.id]
  );
  await logAudit("payment.created", "payment", r!.id, { lab: lab.name, amount });
  touched(lab.id);
  return { ok: true, id: r!.id };
}

export async function deletePayment(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  const r = await query<{ lab_id: string }>(`delete from payments where id = $1 returning lab_id`, [id]);
  if (r[0]) await logAudit("payment.deleted", "payment", id);
  touched(r[0]?.lab_id);
  return { ok: !!r[0] };
}

/** A lab's previous balance and credit limit (debts page). */
export async function setLabAccount(id: string, v: { opening_balance?: number; credit_limit?: number }): Promise<{ ok: boolean }> {
  if (!(await requireRole("accountant"))) return { ok: false };
  await ensurePanel();
  await query(`update labs set opening_balance = $2, credit_limit = $3 where id = $1`,
    [id, Math.round(Number(v.opening_balance) || 0), Math.max(0, Math.round(Number(v.credit_limit) || 0))]);
  await logAudit("lab.account", "lab", id, v);
  touched(id);
  return { ok: true };
}
