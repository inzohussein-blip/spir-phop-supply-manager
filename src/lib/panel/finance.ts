import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";
import { today } from "@/lib/utils";

/**
 * Lab balances in the admin panel, the same way the sales station counts them: what a lab owes is
 * its previous balance plus its valid credit invoices, less its payments. A payment goes to its own
 * invoice first, then to the oldest ones; an invoice past its due date with something left is late.
 */
export interface Credit { id: string; sale_no: number; sale_date: string; due_date: string | null; net: number; paid: number; remaining: number; late: boolean; days_late: number }
export interface LabAccount { id: string; name: string; phone: string | null; opening: number; limit: number; invoices: number; paid: number; balance: number; overdue: number; credits: Credit[] }

type SaleRow = { id: string; lab_id: string; sale_no: number; sale_date: string; due_date: string | null; net: number };
type PayRow = { id: string; lab_id: string; amount: number; sale_id: string | null; pay_date: string };

function allocate(sales: SaleRow[], pays: PayRow[], day: string): Credit[] {
  const left = new Map(sales.map((s) => [s.id, s.net]));
  let loose = 0;
  for (const p of pays) {
    let a = p.amount;
    if (p.sale_id && left.has(p.sale_id)) { const take = Math.min(a, left.get(p.sale_id)!); left.set(p.sale_id, left.get(p.sale_id)! - take); a -= take; }
    loose += a;
  }
  for (const s of [...sales].sort((x, y) => x.sale_date.localeCompare(y.sale_date) || x.sale_no - y.sale_no)) {
    if (loose <= 0) break;
    const take = Math.min(loose, left.get(s.id)!);
    left.set(s.id, left.get(s.id)! - take);
    loose -= take;
  }
  return sales.map((s) => {
    const remaining = left.get(s.id)!;
    const late = remaining > 0 && !!s.due_date && s.due_date < day;
    const days = late ? Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${s.due_date}T00:00:00Z`)) / 86_400_000) : 0;
    return { id: s.id, sale_no: s.sale_no, sale_date: s.sale_date, due_date: s.due_date, net: s.net, paid: s.net - remaining, remaining, late, days_late: days };
  });
}

export async function labAccounts(labId = ""): Promise<LabAccount[]> {
  await ensurePanel();
  const day = today();
  const labs = await query<{ id: string; name: string; phone: string | null; opening: number; lim: number }>(
    `select id, name, phone, opening_balance::float as opening, credit_limit::float as lim from labs where ($1 = '' or id::text = $1) order by name`, [labId]);
  const sales = await query<SaleRow>(
    `select id, lab_id, sale_no, sale_date, due_date, net_total::float as net from sales
      where status = 'done' and pay = 'credit' and lab_id is not null and ($1 = '' or lab_id::text = $1)`, [labId]);
  const pays = await query<PayRow>(`select id, lab_id, amount::float as amount, sale_id, pay_date from payments where ($1 = '' or lab_id::text = $1)`, [labId]);
  // A return off the balance counts like a payment on its own invoice.
  const rets = await query<PayRow>(
    `select r.id, r.lab_id, r.total::float as amount, r.sale_id, r.return_date as pay_date from sale_returns r join sales s on s.id = r.sale_id
      where r.refund = 'credit' and s.status = 'done' and r.lab_id is not null and ($1 = '' or r.lab_id::text = $1)`, [labId]);
  return labs.map((l) => {
    const mine = sales.filter((s) => s.lab_id === l.id);
    const mp = pays.filter((p) => p.lab_id === l.id);
    const mr = rets.filter((r) => r.lab_id === l.id);
    const credits = allocate(mine, [...mr, ...mp], day);
    const invoices = mine.reduce((a, s) => a + s.net, 0) - mr.reduce((a, r) => a + r.amount, 0);
    const paid = mp.reduce((a, p) => a + p.amount, 0);
    return {
      id: l.id, name: l.name, phone: l.phone, opening: l.opening, limit: l.lim, invoices, paid,
      balance: l.opening + invoices - paid,
      overdue: credits.filter((c) => c.late).reduce((a, c) => a + c.remaining, 0),
      credits,
    };
  });
}

/** One invoice's payment state (invoice page). */
export async function saleCredit(saleId: string): Promise<Credit | null> {
  const s = await queryOne<{ lab_id: string | null; pay: string }>(`select lab_id, pay from sales where id = $1`, [saleId]);
  if (!s?.lab_id || s.pay !== "credit") return null;
  const [acc] = await labAccounts(s.lab_id);
  return acc?.credits.find((c) => c.id === saleId) ?? null;
}

export interface StatementRow { date: string; kind: "opening" | "sale" | "payment" | "return"; ref: string; debit: number; credit: number; balance: number; note: string | null }
/** A lab's statement: its previous balance, credit invoices and payments, with the running balance. */
export async function statement(labId: string): Promise<{ lab: LabAccount; rows: StatementRow[] } | null> {
  const [lab] = await labAccounts(labId);
  if (!lab) return null;
  const sales = await query<{ sale_no: number; sale_date: string; net: number; due_date: string | null; created_at: string }>(
    `select sale_no, sale_date, net_total::float as net, due_date, created_at from sales where status = 'done' and pay = 'credit' and lab_id = $1`, [labId]);
  const pays = await query<{ receipt_no: number; pay_date: string; amount: number; note: string | null; created_at: string }>(
    `select receipt_no, pay_date, amount::float as amount, note, created_at from payments where lab_id = $1`, [labId]);
  const rets = await query<{ return_no: number; return_date: string; total: number; created_at: string }>(
    `select r.return_no, r.return_date, r.total::float as total, r.created_at from sale_returns r join sales s on s.id = r.sale_id
      where r.refund = 'credit' and s.status = 'done' and r.lab_id = $1`, [labId]);
  const ev = [
    ...rets.map((r) => ({ date: r.return_date, at: r.created_at, kind: "return" as const, ref: `إشعار مرتجع ${r.return_no}`, debit: 0, credit: r.total, note: null as string | null })),
    ...sales.map((s) => ({ date: s.sale_date, at: s.created_at, kind: "sale" as const, ref: `فاتورة آجلة ${s.sale_no}`, debit: s.net, credit: 0, note: s.due_date ? `تستحق ${s.due_date}` : null })),
    ...pays.map((p) => ({ date: p.pay_date, at: p.created_at, kind: "payment" as const, ref: `سند قبض ${p.receipt_no}`, debit: 0, credit: p.amount, note: p.note })),
  ].sort((a, b) => a.date.localeCompare(b.date) || String(a.at).localeCompare(String(b.at)));
  let bal = lab.opening;
  const rows: StatementRow[] = [{ date: "", kind: "opening", ref: "رصيد سابق", debit: lab.opening > 0 ? lab.opening : 0, credit: lab.opening < 0 ? -lab.opening : 0, balance: bal, note: null }];
  for (const e of ev) { bal += e.debit - e.credit; rows.push({ date: e.date, kind: e.kind, ref: e.ref, debit: e.debit, credit: e.credit, balance: bal, note: e.note }); }
  return { lab, rows };
}
