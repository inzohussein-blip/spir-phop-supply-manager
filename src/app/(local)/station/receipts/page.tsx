"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { HandCoins, Plus, Search, Printer, Trash2, X } from "lucide-react";
import { field } from "@/components/ui/Modal";
import { addPayment, deletePayment, getLabs, getPayments, getSales, saleRef, type Payment } from "@/lib/supply/store";
import { labAccount, saleDues, METHOD } from "@/lib/supply/finance";
import { getPrefs } from "@/lib/supply/prefs";
import { currentUser, logAction } from "@/lib/supply/staff";
import { amountInWords } from "@/lib/tafqit";
import { todayYmd } from "@/lib/local/util";
import { money, CURRENCY } from "@/lib/utils";

const num = (t: string) => Math.round(Number(t.replace(/[,\s]/g, "")) || 0);
const nowTime = () => new Date().toTimeString().slice(0, 5);

/**
 * «سندات القبض»: money received from a lab — part of what it owes, or all of it. The form shows the lab's
 * balance before and after; saving takes the amount off its debts (its credit invoices, the named one
 * first, then the oldest) and off its account, and opens the voucher to print. Below: every voucher,
 * by period, with its total (the same figures as the accounts' «مقبوضات»).
 */
export default function ReceiptsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  // Opened for a lab (from its account or the debts list): the form is ready for it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address bar is read once the page is on screen, never while rendering on the server
    if (params.get("new") || params.get("lab")) setOpen(true);
  }, [params]);

  const list = useMemo(() => [...getPayments()].sort((a, b) => b.created_at - a.created_at), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = list.filter((p) => (!from || p.date >= from) && (!to || p.date <= to) && (!q.trim() || p.lab_name.includes(q.trim()) || p.receipt_ref.includes(q.trim())));
  const total = rows.reduce((a, p) => a + p.amount, 0);
  const today = todayYmd();
  const todayTotal = list.filter((p) => p.date === today).reduce((a, p) => a + p.amount, 0);

  return (
    <div data-testid="receipts-page">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><HandCoins className="size-6" /> سندات القبض</h1>
          <p className="mt-1 text-sm text-muted">قبض جزء من المبلغ أو كله من مختبر: يُخصم من ديونه وحسابه، ويُطبع على استمارة القبض (الإعدادات ← «سند القبض»).</p>
        </div>
        {!open && (
          <button onClick={() => setOpen(true)} data-testid="receipt-new" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            <Plus className="size-4" /> سند قبض جديد
          </button>
        )}
      </div>

      {open && <ReceiptForm labId={params.get("lab") ?? ""} saleId={params.get("sale") ?? ""} onClose={() => { setOpen(false); if (params.size) router.replace("/station/receipts"); }}
        onSaved={(id) => { setTick((n) => n + 1); router.push(`/station/receipt/${id}`); }} />}

      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]"><div className="text-sm text-muted">مقبوضات اليوم</div><div className="mt-1 text-xl font-bold tabular-nums text-brand-dark" data-testid="receipts-today">{money(todayTotal)} {CURRENCY}</div></div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]"><div className="text-sm text-muted">سندات الفترة المعروضة</div><div className="mt-1 text-xl font-bold tabular-nums">{rows.length}</div></div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]"><div className="text-sm text-muted">مجموعها</div><div className="mt-1 text-xl font-bold tabular-nums text-brand-dark" data-testid="receipts-total">{money(total)} {CURRENCY}</div></div>
      </div>

      <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث باسم المختبر أو رقم السند" aria-label="بحث في السندات" className={`${field} ps-8`} />
          </div>
          <label className="flex items-center gap-1 text-xs text-muted">من<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="من تاريخ" className={`${field} w-auto`} /></label>
          <label className="flex items-center gap-1 text-xs text-muted">إلى<input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="إلى تاريخ" className={`${field} w-auto`} /></label>
          {(from || to || q) && <button onClick={() => { setFrom(""); setTo(""); setQ(""); }} className="text-xs text-brand-dark hover:underline">الكل</button>}
        </div>
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">لا توجد سندات قبض{list.length ? " في هذه الفترة" : " بعد"}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="receipts-list">
              <thead className="bg-canvas text-xs text-muted"><tr>
                <th className="p-2.5 text-start">رقم السند</th><th className="p-2.5 text-start">التاريخ</th><th className="p-2.5 text-start">المختبر</th>
                <th className="p-2.5 text-start">المبلغ</th><th className="p-2.5 text-start">الطريقة</th><th className="p-2.5 text-start">الطلب الحالي</th><th className="p-2.5" />
              </tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-t border-line" data-testid="receipt-row">
                    <td className="p-2.5 font-mono"><Link href={`/station/receipt/${p.id}`} className="text-brand-dark hover:underline">{p.receipt_ref}</Link></td>
                    <td className="p-2.5 tabular-nums">{p.date}{p.time ? <span className="text-xs text-muted"> {p.time}</span> : null}</td>
                    <td className="p-2.5">{p.lab_name}{p.for_text ? <div className="text-xs text-muted">{p.for_text}</div> : null}</td>
                    <td className="p-2.5 font-semibold tabular-nums">{money(p.amount)}</td>
                    <td className="p-2.5">{METHOD[p.method]}</td>
                    <td className="p-2.5 tabular-nums text-muted">{p.new_balance != null ? money(p.new_balance) : "—"}</td>
                    <td className="p-2.5">
                      <div className="flex justify-end gap-1">
                        <Link href={`/station/receipt/${p.id}`} title="طباعة" aria-label="طباعة" className="grid size-8 place-items-center rounded-lg border border-line hover:bg-canvas"><Printer className="size-4" /></Link>
                        <button title="حذف" aria-label="حذف السند" onClick={async () => {
                          if (!window.confirm(`حذف السند ${p.receipt_ref}؟ يعود مبلغه (${money(p.amount)}) إلى ديون «${p.lab_name}».`)) return;
                          await deletePayment(p.id); logAction("حذف سند قبض", `${p.receipt_ref} — ${p.lab_name} — ${money(p.amount)}`); setTick((n) => n + 1);
                        }} className="grid size-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/** «استمارة القبض»: the lab, the amount (in figures and in words), date and time, method, what for,
 *  the invoice it pays first (optional), who received it — and the balance before and after. */
function ReceiptForm({ labId, saleId, onClose, onSaved }: { labId: string; saleId: string; onClose: () => void; onSaved: (id: string) => void }) {
  const labs = useMemo(() => [...getLabs()].sort((a, b) => a.name.localeCompare(b.name, "ar")), []);
  const [lab, setLab] = useState(labId);
  // What the lab owes, filled in as soon as it is chosen (the receiver may change it for a part payment).
  const owed = (id: string) => { const a = id ? labAccount(id) : null; return a && a.balance > 0 ? String(Math.round(a.balance)) : ""; };
  const [amount, setAmount] = useState(() => owed(labId));
  const [labName, setLabName] = useState(() => getLabs().find((l) => l.id === labId)?.name ?? "");
  const pick = (id: string) => { setLab(id); setAmount(owed(id)); setSale(""); setErr(""); };
  const [date, setDate] = useState(todayYmd());
  const [time, setTime] = useState(nowTime());
  const [method, setMethod] = useState<Payment["method"]>("cash");
  const [forText, setForText] = useState("");
  const [note, setNote] = useState("");
  const [sale, setSale] = useState(saleId);
  const [by, setBy] = useState(() => currentUser()?.name ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const acc = lab ? labAccount(lab) : null;
  const prev = acc ? Math.round(acc.balance) : 0;
  const amt = num(amount);
  const open = useMemo(() => {
    if (!lab) return [];
    const dues = saleDues();
    return getSales().filter((x) => x.lab_id === lab && x.status === "done" && x.pay === "credit" && (dues.get(x.id)?.remaining ?? 0) > 0)
      .map((x) => ({ sale: x, left: dues.get(x.id)!.remaining }));
  }, [lab]);
  const credit = getPrefs().credit;

  async function save() {
    setBusy(true); setErr("");
    const r = await addPayment({ lab_id: lab, amount: amt, date, time, method, note, for_text: forText, sale_id: sale || undefined, received_by: by });
    setBusy(false);
    if (!r.ok || !r.id) { setErr(r.error ?? "تعذّر الحفظ"); return; }
    logAction("سند قبض", `${labs.find((l) => l.id === lab)?.name ?? ""} — ${money(amt)}`);
    onSaved(r.id);
  }

  return (
    <div className="mb-5 rounded-2xl border border-brand/40 bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="receipt-form">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold"><HandCoins className="size-5 text-brand-dark" /> استمارة قبض</div>
        <button onClick={onClose} aria-label="إغلاق" className="grid size-8 place-items-center rounded-lg hover:bg-canvas"><X className="size-4" /></button>
      </div>
      {!credit && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">البيع الآجل مطفأ من الإعدادات: السند يُسجَّل ويُخصم من رصيد المختبر.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium lg:col-span-2">استلمنا من (المختبر) *
          <input value={labName} list="receipt-labs" autoComplete="off" aria-label="المختبر" placeholder="اكتب اسم المختبر"
            onChange={(e) => { const t = e.target.value; setLabName(t); const m = labs.find((l) => l.name.trim() === t.trim()); if ((m?.id ?? "") !== lab) pick(m?.id ?? ""); }}
            className={`mt-1 ${field}`} />
          <datalist id="receipt-labs">{labs.map((l) => <option key={l.id} value={l.name} />)}</datalist>
        </label>
        <label className="text-sm font-medium">المبلغ *
          <input value={amount} onChange={(e) => { setAmount(e.target.value); setErr(""); }} inputMode="numeric" aria-label="المبلغ" placeholder="0" className={`mt-1 ${field} text-lg font-semibold tabular-nums`} />
        </label>
        {amt > 0 && <p className="text-sm text-muted sm:col-span-2 lg:col-span-3" data-testid="receipt-words">{amountInWords(amt)}</p>}
        <label className="text-sm font-medium">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="التاريخ" className={`mt-1 ${field}`} /></label>
        <label className="text-sm font-medium">الوقت<input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="الوقت" className={`mt-1 ${field}`} /></label>
        <label className="text-sm font-medium">طريقة الدفع
          <select value={method} onChange={(e) => setMethod(e.target.value as Payment["method"])} aria-label="طريقة الدفع" className={`mt-1 ${field}`}>
            {(Object.keys(METHOD) as Payment["method"][]).map((m) => <option key={m} value={m}>{METHOD[m]}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium lg:col-span-2">وذلك عن
          <input value={forText} onChange={(e) => setForText(e.target.value)} aria-label="وذلك عن" placeholder="مثلاً: تسديد جزء من الحساب" className={`mt-1 ${field}`} />
        </label>
        <label className="text-sm font-medium">المستلم<input value={by} onChange={(e) => setBy(e.target.value)} aria-label="المستلم" placeholder="اسم من استلم المبلغ" className={`mt-1 ${field}`} /></label>
        {open.length > 0 && (
          <label className="text-sm font-medium lg:col-span-2">يُخصم أولاً من فاتورة
            <select value={sale} onChange={(e) => setSale(e.target.value)} aria-label="الفاتورة" className={`mt-1 ${field}`}>
              <option value="">الأقدم أولاً (تلقائياً)</option>
              {open.map(({ sale: x, left }) => <option key={x.id} value={x.id}>{saleRef(x)} — {x.sale_date} — المتبقي {money(left)}</option>)}
            </select>
          </label>
        )}
        <label className="text-sm font-medium">ملاحظة<input value={note} onChange={(e) => setNote(e.target.value)} aria-label="ملاحظة" className={`mt-1 ${field}`} /></label>
      </div>
      {lab && (
        <div className="mt-4 grid gap-2 sm:grid-cols-3" data-testid="receipt-balances">
          <div className="rounded-xl bg-canvas px-3 py-2 text-center"><div className="text-xs text-muted">الطلب السابق</div><div className="font-semibold tabular-nums" data-testid="receipt-prev">{money(prev)} {CURRENCY}</div></div>
          <div className="rounded-xl bg-canvas px-3 py-2 text-center"><div className="text-xs text-muted">المبلغ المستلم</div><div className="font-semibold tabular-nums">{money(amt)} {CURRENCY}</div></div>
          <div className="rounded-xl bg-brand-light px-3 py-2 text-center"><div className="text-xs text-muted">الطلب الحالي</div><div className="font-bold tabular-nums text-brand-dark" data-testid="receipt-next">{money(prev - amt)} {CURRENCY}</div></div>
        </div>
      )}
      {lab && prev <= 0 && <p className="mt-2 text-xs text-muted" data-testid="receipt-no-debt">لا يوجد دين على هذا المختبر الآن (فواتيره نقدية أو مسدّدة) — يمكنك تسجيل مبلغ مقدّم يبقى رصيداً له.</p>}
      {labName.trim() && !lab && <p className="mt-2 text-xs text-amber-700">اختر المختبر من القائمة كما هو مسجّل في «المختبرات والديون».</p>}
      {lab && amt > prev && prev > 0 && <p className="mt-2 text-xs text-amber-700">المبلغ أكبر من الطلب السابق: يبقى الفرق رصيداً للمختبر (دائن).</p>}
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">إلغاء</button>
        <button disabled={busy || !lab || amt <= 0} onClick={save} data-testid="receipt-save" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          <Printer className="size-4" /> حفظ وطباعة السند
        </button>
      </div>
    </div>
  );
}
