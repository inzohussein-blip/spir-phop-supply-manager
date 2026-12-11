"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";

type Res = { ok: boolean; error?: string };
const METHODS = ["cash", "transfer", "cheque"];
const refresh = () => { for (const p of ["/cashbox", "/expenses", "/profit"]) revalidatePath(p); };

/** An expense (مصروف): the accountant (or an admin) records it; a closed day takes none. */
export async function addExpense(v: { title: string; amount: number; category?: string; method?: string; date?: string; note?: string }): Promise<Res> {
  const u = await requireRole("accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const title = String(v?.title ?? "").trim().slice(0, 160);
  const amount = Math.round(Number(v?.amount) || 0);
  if (!title) return { ok: false, error: "اكتب البيان" };
  if (amount <= 0) return { ok: false, error: "أدخل مبلغاً صحيحاً" };
  const day = isoDate(v?.date, today());
  if (await queryOne(`select 1 from cash_closings where day = $1`, [day])) return { ok: false, error: "صندوق هذا اليوم مغلق — أعد فتحه أولاً" };
  const method = METHODS.includes(String(v?.method)) ? String(v.method) : "cash";
  const r = await queryOne<{ id: string }>(
    `insert into expenses (spent_on, title, category, amount, method, note, created_by) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [day, title, String(v?.category ?? "").trim().slice(0, 60) || null, amount, method, String(v?.note ?? "").trim().slice(0, 300) || null, u.id]);
  await logAudit("expense.created", "expense", r?.id ?? null, { amount, title, day });
  refresh();
  return { ok: true };
}

export async function deleteExpense(id: string): Promise<Res> {
  const u = await requireRole("accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const e = await queryOne<{ spent_on: string; amount: number; title: string }>(`select spent_on::text, amount::float, title from expenses where id = $1`, [String(id)]);
  if (!e) return { ok: false };
  if (await queryOne(`select 1 from cash_closings where day = $1`, [e.spent_on])) return { ok: false, error: "صندوق ذلك اليوم مغلق — أعد فتحه أولاً" };
  await query(`delete from expenses where id = $1`, [String(id)]);
  await logAudit("expense.deleted", "expense", String(id), { amount: e.amount, title: e.title });
  refresh();
  return { ok: true };
}

/** Close a day: the cash counted in the drawer, against what the records expect. */
export async function closeDay(v: { day: string; expected: number; counted: number; notes?: string }): Promise<Res> {
  const u = await requireRole("accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const day = isoDate(v?.day);
  if (!day || day > today()) return { ok: false, error: "يوم غير صالح" };
  const counted = Math.round(Number(v?.counted));
  if (!Number.isFinite(counted)) return { ok: false, error: "اكتب المبلغ المعدود" };
  await query(
    `insert into cash_closings (day, expected, counted, notes, closed_by) values ($1, $2, $3, $4, $5)
     on conflict (day) do update set expected = excluded.expected, counted = excluded.counted, notes = excluded.notes, closed_by = excluded.closed_by, closed_at = now()`,
    [day, Math.round(Number(v?.expected) || 0), counted, String(v?.notes ?? "").trim().slice(0, 300) || null, u.id]);
  await logAudit("cash.closed", "cash", null, { day, expected: v?.expected, counted });
  refresh();
  return { ok: true };
}

export async function reopenDay(day: string): Promise<Res> {
  const u = await requireRole("admin");
  if (!u) return { ok: false, error: "إعادة الفتح للمدير فقط" };
  await ensurePanel();
  await query(`delete from cash_closings where day = $1`, [isoDate(day)]);
  await logAudit("cash.reopened", "cash", null, { day });
  refresh();
  return { ok: true };
}
