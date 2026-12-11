"use client";

import Link from "next/link";
import { Wallet, X } from "lucide-react";
import type { labAccount } from "@/lib/supply/finance";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";
import { inp } from "./ui";
import { plusDays } from "./lines";

/**
 * The sales board's «نقدي / آجل» box: how the invoice is paid, what the lab already owes, and for a
 * credit invoice its due date, «المبلغ المدفوع» (or, saved, what is paid of it) and what stays owed.
 */
export function BoardPayBox({ pay, setPay, account, due, setDue, setDueTouched, date, creditDays, editing, savedCredit, paidNow, setPaidNow, paidTyped, net, paidPart, owedPart }: {
  pay: "cash" | "credit"; setPay: (v: "cash" | "credit") => void;
  account: ReturnType<typeof labAccount>;
  due: string; setDue: (v: string) => void; setDueTouched: (v: boolean) => void;
  date: string; creditDays: number;
  /** A saved invoice on the board, and whether it was saved on credit. */
  editing: boolean; savedCredit: boolean;
  paidNow: string; setPaidNow: (v: string) => void;
  /** The typed amount as a number, the invoice's net, and its paid and owed parts. */
  paidTyped: number; net: number; paidPart: number; owedPart: number;
}) {
  return (

    <div className="mt-4 rounded-xl border border-line p-3" data-testid="board-pay">
      {/* One row: how it is paid, what the lab already owes, its statement. */}
      <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs" data-testid="board-pay-row">
        <Wallet className="size-3.5 shrink-0 text-muted" aria-hidden />
        <div className="flex shrink-0 overflow-hidden rounded-lg border border-line text-[12.5px]">
          {([["cash", "نقدي"], ["credit", "آجل"]] as const).map(([k, l]) => (
            <button key={k} type="button" data-testid={`pay-${k}`} onClick={() => setPay(k)} className={`px-3.5 py-1 ${pay === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>{l}</button>
          ))}
        </div>
        {account && (
          <>
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 ${account.balance > 0 ? "bg-amber-50 text-amber-800" : "bg-canvas"}`} data-testid="board-prev-debt">الديون: <b className="tabular-nums">{money(account.balance)}</b></span>
            {account.overdue > 0 && <span className="shrink-0 rounded-full bg-red-50 px-2 py-1 font-semibold text-red-700" data-testid="board-overdue">متأخر: {money(account.overdue)}</span>}
            <Link href={`/station/statement/${account.lab.id}`} className="shrink-0 rounded-full border border-line px-2 py-1 text-brand-dark hover:bg-canvas">كشف الحساب</Link>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {pay === "credit" && (
          <>
            <div className="text-xs text-muted">تاريخ الاستحقاق (اختياري)
              <div className="mt-1 flex items-center gap-1">
                <input type="date" value={due} onChange={(e) => { setDue(e.target.value); setDueTouched(true); }} data-testid="board-due" className={`block ${inp}`} />
                {due
                  ? <button type="button" onClick={() => { setDue(""); setDueTouched(true); }} aria-label="بدون تاريخ استحقاق" data-testid="board-due-clear" className="grid size-8 place-items-center rounded-lg border border-line hover:bg-canvas"><X className="size-3.5" /></button>
                  : <button type="button" onClick={() => { setDue(plusDays(date || todayYmd(), creditDays)); setDueTouched(true); }} data-testid="board-due-fill" className="whitespace-nowrap rounded-lg border border-line px-2 py-1.5 hover:bg-canvas">بعد {creditDays} يوماً</button>}
              </div>
            </div>
            {!editing ? (
              <label className="text-xs text-muted">المبلغ المدفوع
                <input value={paidNow} onChange={(e) => setPaidNow(e.target.value)} inputMode="numeric" placeholder="0" aria-label="المبلغ المدفوع" data-testid="board-paid-now" className={`mt-1 block w-32 ${inp}`} />
                {paidTyped > net && <span className="mt-0.5 block text-[11px] text-amber-700" data-testid="board-paid-over">أكبر من الفاتورة — يُحتسب {money(net)}</span>}
              </label>
            ) : (
              <div className="text-xs text-muted">المدفوع
                <div className="mt-1 rounded-lg bg-canvas px-3 py-2 text-sm font-bold tabular-nums" data-testid="board-paid">{money(paidPart)}</div>
              </div>
            )}
            <div className="text-xs text-muted">المتبقي (آجل)
              <div className="mt-1 rounded-lg bg-canvas px-3 py-2 text-sm font-bold tabular-nums text-amber-800" data-testid="board-remaining">{money(owedPart)}</div>
            </div>
          </>
        )}
      </div>
      {account && pay === "credit" && (
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          {pay === "credit" && <span className="rounded-full bg-canvas px-2.5 py-1">بعد الفاتورة: <b className="tabular-nums">{money(editing && savedCredit ? account.balance : account.balance + owedPart)}</b></span>}
          {account.lab.credit_limit ? <span className={`rounded-full px-2.5 py-1 ${account.balance + (pay === "credit" ? net : 0) > account.lab.credit_limit ? "bg-red-50 font-semibold text-red-700" : "bg-canvas"}`}>الحد الأعلى: {money(account.lab.credit_limit)}</span> : null}
        </div>
      )}
    </div>
  );
}
