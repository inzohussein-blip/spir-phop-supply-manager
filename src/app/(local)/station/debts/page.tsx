"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Wallet, AlertTriangle, Search, FileText, Plus, Pencil, Receipt, Trash2, Clock } from "lucide-react";
import { Modal, field } from "@/components/ui/Modal";
import { PaymentDialog } from "@/components/station/PaymentDialog";
import { labAccounts, overdueInvoices, collectedOn, METHOD, type LabAccount } from "@/lib/supply/finance";
import { deletePayment, getPayments, saleRef, setLabAccount } from "@/lib/supply/store";
import { getPrefs } from "@/lib/supply/prefs";
import { todayYmd } from "@/lib/local/util";
import { money, CURRENCY } from "@/lib/utils";

function Tile({ label, value, tone }: { label: string; value: string; tone?: "danger" | "warn" }) {
  const c = tone === "danger" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "text-brand-dark";
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${c}`}>{value}</div>
    </div>
  );
}

/** «الديون والتحصيل»: what each lab owes, payments and receipts, overdue invoices. */
export default function StationDebtsPage() {
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);
  const today = todayYmd();
  const on = getPrefs().credit;
  const accounts = useMemo(() => labAccounts(today), [today, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const late = useMemo(() => overdueInvoices(today), [today, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const payments = useMemo(() => [...getPayments()].sort((a, b) => b.created_at - a.created_at), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = useMemo(() => collectedOn(today), [today, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"owing" | "overdue" | "limit" | "all">("owing");
  const [pay, setPay] = useState<LabAccount | null>(null);
  const [edit, setEdit] = useState<LabAccount | null>(null);
  const [msg, setMsg] = useState("");

  const rows = accounts
    .filter((a) => !q.trim() || a.lab.name.includes(q.trim()))
    .filter((a) => only === "all" || (only === "owing" ? a.balance > 0 : only === "overdue" ? a.overdue > 0 : a.overLimit))
    .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);
  const total = accounts.reduce((a, x) => a + Math.max(0, x.balance), 0);
  const overdue = accounts.reduce((a, x) => a + x.overdue, 0);

  return (
    <div>
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Wallet className="size-6" /> الديون والتحصيل</h1>
        <p className="mt-1 text-sm text-muted">رصيد كل مختبر من فواتيره الآجلة ومرتجعاته ودفعاته، سندات القبض، وكشف الحساب — والفواتير المتأخرة عن موعد سدادها.</p>
        {!on && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">البيع الآجل مطفأ من الإعدادات — تبقى الأرصدة السابقة ظاهرة هنا.</p>}
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="مجموع الديون" value={`${money(total)} ${CURRENCY}`} />
        <Tile label="المتأخر عن السداد" value={`${money(overdue)} ${CURRENCY}`} tone={overdue ? "danger" : undefined} />
        <Tile label="مختبرات عليها رصيد" value={String(accounts.filter((a) => a.balance > 0).length)} tone="warn" />
        <Tile label="مقبوضات اليوم" value={`${money(got.total)} ${CURRENCY}`} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث باسم المختبر…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <div className="flex overflow-hidden rounded-lg border border-line text-sm">
          {([["owing", "عليها رصيد"], ["overdue", "متأخرة"], ["limit", "تجاوزت الحد"], ["all", "الكل"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setOnly(k)} className={`px-3 py-1.5 ${only === k ? "bg-brand text-white" : "hover:bg-canvas"}`}>{l}</button>
          ))}
        </div>
      </div>
      {msg && <p className="mb-3 text-sm text-brand-dark" role="status">{msg}</p>}

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[860px] text-sm" data-testid="debts-list">
          <thead className="border-b border-line text-right text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">المختبر</th>
              <th className="px-4 py-3 font-medium">الرصيد</th>
              <th className="px-4 py-3 font-medium">المتأخر</th>
              <th className="px-4 py-3 font-medium">أقدم استحقاق</th>
              <th className="px-4 py-3 font-medium">آخر دفعة</th>
              <th className="px-4 py-3 font-medium">الحد الأعلى</th>
              <th className="px-4 py-3 font-medium">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">لا مختبرات مطابقة</td></tr>}
            {rows.map((a) => (
              <tr key={a.lab.id} data-lab={a.lab.name} className="border-b border-line last:border-0 hover:bg-canvas">
                <td className="px-4 py-3">
                  <div className="font-medium">{a.lab.name}</div>
                  <div className="text-[11px] text-muted">{a.openInvoices} فاتورة غير مسددة{a.opening ? ` · رصيد سابق ${money(a.opening)}` : ""}</div>
                </td>
                <td className={`px-4 py-3 font-bold tabular-nums ${a.balance > 0 ? "" : "text-emerald-700"}`} data-testid="debt-balance">{money(a.balance)}</td>
                <td className={`px-4 py-3 tabular-nums ${a.overdue ? "font-semibold text-red-600" : "text-muted"}`}>{a.overdue ? money(a.overdue) : "—"}</td>
                <td className="px-4 py-3 tabular-nums text-muted">{a.oldestDue ?? "—"}</td>
                <td className="px-4 py-3 tabular-nums text-muted">{a.lastPayment ?? "—"}</td>
                <td className="px-4 py-3 tabular-nums">
                  {a.lab.credit_limit ? <span className={a.overLimit ? "font-semibold text-red-600" : ""}>{money(a.lab.credit_limit)}</span> : <span className="text-muted">—</span>}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    <button onClick={() => setPay(a)} className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-dark"><Plus className="size-3.5" /> دفعة</button>
                    <Link href={`/station/statement/${a.lab.id}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas"><FileText className="size-3.5" /> كشف حساب</Link>
                    <button onClick={() => setEdit(a)} title="الرصيد السابق والحد الأعلى" aria-label={`حساب ${a.lab.name}`} className="grid size-7 place-items-center rounded-lg border border-line hover:bg-canvas"><Pencil className="size-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold"><Clock className="size-4 text-red-500" /> الفواتير المتأخرة</div>
          {late.length === 0 ? <p className="py-4 text-center text-sm text-muted">لا فواتير متأخرة.</p> : (
            <ul className="flex flex-col gap-1.5" data-testid="overdue-list">
              {late.slice(0, 30).map(({ sale, due, days }) => (
                <li key={sale.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50/60 px-3 py-2 text-sm">
                  <Link href={`/station/invoice/${sale.id}`} className="font-mono text-xs underline" dir="ltr">{saleRef(sale)}</Link>
                  <span className="flex-1 truncate">{sale.lab_name}</span>
                  <span className="text-xs text-red-700">متأخرة {days} يوم</span>
                  <b className="tabular-nums">{money(due.remaining)}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold"><Receipt className="size-4 text-brand" /> سندات القبض</div>
          {payments.length === 0 ? <p className="py-4 text-center text-sm text-muted">لا دفعات بعد.</p> : (
            <ul className="flex max-h-96 flex-col gap-1.5 overflow-y-auto" data-testid="payments-list">
              {payments.slice(0, 100).map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm">
                  <span className="font-mono text-xs text-muted" dir="ltr">{p.receipt_ref}</span>
                  <span className="flex-1 truncate">{p.lab_name} <span className="text-[11px] text-muted">· {p.date} · {METHOD[p.method]}</span></span>
                  <b className="tabular-nums">{money(p.amount)}</b>
                  <Link href={`/station/receipt/${p.id}`} className="rounded-md border border-line px-2 py-0.5 text-xs hover:bg-surface">طباعة</Link>
                  <button onClick={async () => { if (!window.confirm("حذف سند القبض؟ يعود المبلغ إلى رصيد المختبر.")) return; await deletePayment(p.id); reload(); }} aria-label="حذف السند" className="grid size-6 place-items-center rounded-md text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {pay && <PaymentDialog labId={pay.lab.id} balance={pay.balance} suggested={Math.max(0, pay.overdue || pay.balance)} onClose={() => setPay(null)} onDone={() => { setPay(null); setMsg("سُجّلت الدفعة."); reload(); }} />}
      {edit && <AccountDialog a={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
      {late.length > 0 && <p className="mt-4 flex items-center gap-1 text-xs text-muted"><AlertTriangle className="size-3.5" /> الفاتورة الآجلة تستحق بعد {getPrefs().creditDays} يوماً من تاريخها (تُغيَّر من الإعدادات أو لكل فاتورة في لوحة البيع).</p>}
    </div>
  );
}

function AccountDialog({ a, onClose, onDone }: { a: LabAccount; onClose: () => void; onDone: () => void }) {
  const [opening, setOpening] = useState(String(a.lab.opening_balance ?? ""));
  const [limit, setLimit] = useState(String(a.lab.credit_limit ?? ""));
  return (
    <Modal open onClose={onClose} title={`حساب ${a.lab.name}`}>
      <div className="grid gap-3">
        <label className="text-sm font-medium">الرصيد السابق (ما كان عليه قبل التعامل عبر المنظومة)
          <input value={opening} onChange={(e) => setOpening(e.target.value)} inputMode="numeric" aria-label="الرصيد السابق" className={`mt-1 ${field}`} />
        </label>
        <label className="text-sm font-medium">الحد الأعلى للدين (فارغ: بلا حد)
          <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" aria-label="الحد الأعلى" className={`mt-1 ${field}`} />
        </label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">إلغاء</button>
          <button onClick={async () => { await setLabAccount(a.lab.id, { opening_balance: opening.trim() ? Number(opening.replace(/,/g, "")) : null, credit_limit: limit.trim() ? Number(limit.replace(/,/g, "")) : null }); onDone(); }} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">حفظ</button>
        </div>
      </div>
    </Modal>
  );
}
