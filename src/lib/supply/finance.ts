"use client";

/**
 * The money side of the sales station, computed from the records on this device: what each lab
 * owes (credit invoices − credit returns − payments, from its opening balance), how much of each
 * credit invoice is paid (payments for an invoice go to it first, the rest to the oldest), the
 * lab's statement, and the overdue invoices.
 */

import { getLabs, getPayments, getReturns, getSales, saleRef, type Lab, type Payment, type Sale, type SaleReturn } from "./store";
import { todayYmd } from "@/lib/local/util";

export type DueStatus = "paid" | "partial" | "unpaid";
export interface SaleDue { paid: number; remaining: number; status: DueStatus; overdue: boolean; returned: number }
export interface LabAccount {
  lab: Lab;
  opening: number;
  /** Credit invoices (net), credit returns, payments. */
  invoiced: number;
  returned: number;
  paid: number;
  /** What the lab owes now (negative: the company owes it). */
  balance: number;
  /** The part of the balance past its due date, and the oldest due date not paid. */
  overdue: number;
  oldestDue: string | null;
  lastPayment: string | null;
  openInvoices: number;
  overLimit: boolean;
}

const credited = (r: SaleReturn) => r.refund === "credit";

/** Everything the accounts need, read once. */
function snapshot() {
  const sales = getSales().filter((s) => s.status === "done");
  const payments = getPayments();
  const returns = getReturns();
  return { sales, payments, returns };
}

/** Per credit invoice: paid, remaining, status and overdue — for every lab. */
export function saleDues(today = todayYmd(), snap = snapshot()): Map<string, SaleDue> {
  const out = new Map<string, SaleDue>();
  const returnedBy = new Map<string, number>();
  for (const r of snap.returns) if (credited(r)) returnedBy.set(r.sale_id, (returnedBy.get(r.sale_id) ?? 0) + r.total);
  const labs = getLabs();
  const byLab = new Map<string, Sale[]>();
  for (const s of snap.sales) {
    if (s.pay !== "credit") {
      out.set(s.id, { paid: s.net_total, remaining: 0, status: "paid", overdue: false, returned: 0 });
      continue;
    }
    (byLab.get(s.lab_id) ?? byLab.set(s.lab_id, []).get(s.lab_id)!).push(s);
  }
  for (const [labId, list] of byLab) {
    const owed = new Map<string, number>();
    const sorted = [...list].sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.created_at - b.created_at);
    for (const s of sorted) owed.set(s.id, Math.max(0, s.net_total - (returnedBy.get(s.id) ?? 0)));
    const paid = new Map<string, number>();
    const opening = Math.max(0, labs.find((l) => l.id === labId)?.opening_balance ?? 0);
    let pool = 0;
    for (const p of snap.payments.filter((x) => x.lab_id === labId)) {
      if (p.sale_id && owed.has(p.sale_id)) {
        const room = (owed.get(p.sale_id) ?? 0) - (paid.get(p.sale_id) ?? 0);
        const take = Math.min(room, p.amount);
        paid.set(p.sale_id, (paid.get(p.sale_id) ?? 0) + take);
        pool += p.amount - take;
      } else pool += p.amount;
    }
    pool -= Math.min(pool, opening); // the opening balance is the oldest debt
    for (const s of sorted) {
      const room = (owed.get(s.id) ?? 0) - (paid.get(s.id) ?? 0);
      const take = Math.min(room, pool);
      if (take > 0) { paid.set(s.id, (paid.get(s.id) ?? 0) + take); pool -= take; }
    }
    for (const s of sorted) {
      const o = owed.get(s.id) ?? 0, p = paid.get(s.id) ?? 0, rem = Math.max(0, o - p);
      out.set(s.id, {
        paid: p, remaining: rem, returned: returnedBy.get(s.id) ?? 0,
        status: rem <= 0 ? "paid" : p > 0 ? "partial" : "unpaid",
        overdue: rem > 0 && !!s.due_date && s.due_date < today,
      });
    }
  }
  return out;
}

/** Every lab's account (labs with nothing on credit included when they have an opening balance). */
export function labAccounts(today = todayYmd()): LabAccount[] {
  const snap = snapshot();
  const dues = saleDues(today, snap);
  return getLabs().map((lab) => {
    const credit = snap.sales.filter((s) => s.lab_id === lab.id && s.pay === "credit");
    const invoiced = credit.reduce((a, s) => a + s.net_total, 0);
    const returned = snap.returns.filter((r) => r.lab_id === lab.id && credited(r)).reduce((a, r) => a + r.total, 0);
    const pays = snap.payments.filter((p) => p.lab_id === lab.id);
    const paid = pays.reduce((a, p) => a + p.amount, 0);
    const opening = lab.opening_balance ?? 0;
    const balance = opening + invoiced - returned - paid;
    const late = credit.filter((s) => dues.get(s.id)?.overdue);
    return {
      lab, opening, invoiced, returned, paid, balance,
      overdue: late.reduce((a, s) => a + (dues.get(s.id)?.remaining ?? 0), 0),
      oldestDue: late.map((s) => s.due_date!).sort()[0] ?? null,
      lastPayment: pays.map((p) => p.date).sort().pop() ?? null,
      openInvoices: credit.filter((s) => (dues.get(s.id)?.remaining ?? 0) > 0).length,
      overLimit: !!lab.credit_limit && balance > lab.credit_limit,
    };
  });
}
export const labAccount = (labId: string) => labAccounts().find((a) => a.lab.id === labId) ?? null;

/**
 * What the lab owed apart from this invoice («ديون سابقة» under the invoice's totals): its balance
 * now, less what is still left on this invoice when it is a credit one already saved.
 */
export function previousDebt(labId: string, saleId?: string | null): number {
  const acc = labAccount(labId);
  if (!acc) return 0;
  const left = saleId ? saleDues().get(saleId)?.remaining ?? 0 : 0;
  return Math.round(acc.balance - left);
}

/** The overdue credit invoices, oldest first. */
export function overdueInvoices(today = todayYmd()): { sale: Sale; due: SaleDue; days: number }[] {
  const snap = snapshot();
  const dues = saleDues(today, snap);
  const day = (d: string) => new Date(`${d}T00:00:00`).getTime();
  return snap.sales.filter((s) => dues.get(s.id)?.overdue)
    .map((s) => ({ sale: s, due: dues.get(s.id)!, days: Math.round((day(today) - day(s.due_date!)) / 86_400_000) }))
    .sort((a, b) => b.days - a.days);
}

export interface StatementRow { date: string; kind: "opening" | "invoice" | "return" | "payment"; ref: string; label: string; debit: number; credit: number; balance: number; id?: string }
/** A lab's statement for a period: the balance brought forward, then every movement with the running balance. */
export function labStatement(labId: string, from: string, to: string): { lab: Lab | null; rows: StatementRow[]; opening: number; closing: number; debit: number; credit: number } {
  const lab = getLabs().find((l) => l.id === labId) ?? null;
  const snap = snapshot();
  type M = Omit<StatementRow, "balance"> & { at: number };
  const moves: M[] = [
    ...snap.sales.filter((s) => s.lab_id === labId && s.pay === "credit").map((s) => ({ date: s.sale_date, at: s.created_at, kind: "invoice" as const, ref: saleRef(s), label: `فاتورة آجلة${s.due_date ? ` — تستحق ${s.due_date}` : ""}`, debit: s.net_total, credit: 0, id: s.id })),
    ...snap.returns.filter((r) => r.lab_id === labId && credited(r)).map((r) => ({ date: r.date, at: r.created_at, kind: "return" as const, ref: r.return_ref, label: `مرتجع من الفاتورة ${r.sale_ref}`, debit: 0, credit: r.total, id: r.id })),
    ...snap.payments.filter((p) => p.lab_id === labId).map((p: Payment) => ({ date: p.date, at: p.created_at, kind: "payment" as const, ref: p.receipt_ref, label: `سند قبض — ${METHOD[p.method]}${p.note ? ` — ${p.note}` : ""}`, debit: 0, credit: p.amount, id: p.id })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at);
  let bal = lab?.opening_balance ?? 0;
  for (const m of moves) if (from && m.date < from) bal += m.debit - m.credit;
  const opening = bal;
  const rows: StatementRow[] = [{ date: from || "", kind: "opening", ref: "", label: from ? "رصيد سابق" : "الرصيد الافتتاحي", debit: 0, credit: 0, balance: opening }];
  let debit = 0, credit = 0;
  for (const m of moves) {
    if ((from && m.date < from) || (to && m.date > to)) continue;
    bal += m.debit - m.credit; debit += m.debit; credit += m.credit;
    const { at: _at, ...row } = m;
    void _at;
    rows.push({ ...row, balance: bal });
  }
  return { lab, rows, opening, closing: bal, debit, credit };
}

export const METHOD: Record<Payment["method"], string> = { cash: "نقداً", transfer: "حوالة", cheque: "صك" };
export const DUE_LABEL: Record<DueStatus, string> = { paid: "مدفوعة", partial: "مدفوعة جزئياً", unpaid: "غير مدفوعة" };

/** Money received on a day (payments + cash invoices). */
export function collectedOn(day: string) {
  const snap = snapshot();
  const cash = snap.sales.filter((s) => s.sale_date === day && s.pay !== "credit").reduce((a, s) => a + s.net_total, 0);
  const pays = snap.payments.filter((p) => p.date === day);
  const refunds = snap.returns.filter((r) => r.date === day && r.refund === "cash").reduce((a, r) => a + r.total, 0);
  return { cash, payments: pays.reduce((a, p) => a + p.amount, 0), count: pays.length, refunds, total: cash + pays.reduce((a, p) => a + p.amount, 0) - refunds };
}
