"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock, LockOpen, Plus, Trash2 } from "lucide-react";
import { addExpense, closeDay, deleteExpense, reopenDay } from "@/app/actions/cash";

const field = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";

/** A new expense (البيان، المبلغ، التصنيف، طريقة الدفع، التاريخ). */
export function ExpenseForm({ day, categories, withDate = false }: { day: string; categories: string[]; withDate?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ title: "", amount: "", category: "", method: "cash", date: day, note: "" });
  const set = (k: keyof typeof v, x: string) => setV((c) => ({ ...c, [k]: x }));
  function save(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await addExpense({ ...v, amount: Number(v.amount.replace(/,/g, "")) });
      if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
      toast.success("سُجّل المصروف");
      setV((c) => ({ ...c, title: "", amount: "", note: "" }));
      router.refresh();
    });
  }
  return (
    <form onSubmit={save} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.9fr_0.7fr_auto]" data-testid="expense-form">
      <input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="البيان (إيجار، رواتب، نقل…)" required aria-label="البيان" className={field} />
      <input value={v.amount} onChange={(e) => set("amount", e.target.value)} inputMode="numeric" placeholder="المبلغ" required aria-label="المبلغ" className={field} />
      <input value={v.category} onChange={(e) => set("category", e.target.value)} list="expense-cats" placeholder="التصنيف" aria-label="التصنيف" className={field} />
      <datalist id="expense-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <select value={v.method} onChange={(e) => set("method", e.target.value)} aria-label="طريقة الدفع" className={field}>
        <option value="cash">من الصندوق</option><option value="transfer">حوالة</option><option value="cheque">صك</option>
      </select>
      <button type="submit" disabled={pending} className={btn}><Plus className="size-4" /> إضافة مصروف</button>
      {withDate && (
        <label className="text-xs text-muted sm:col-span-2 lg:col-span-1">التاريخ
          <input type="date" value={v.date} onChange={(e) => set("date", e.target.value)} aria-label="تاريخ المصروف" className={`mt-1 ${field}`} />
        </label>
      )}
      {withDate && <input value={v.note} onChange={(e) => set("note", e.target.value)} placeholder="ملاحظة (اختياري)" aria-label="ملاحظة" className={`${field} self-end sm:col-span-2 lg:col-span-4`} />}
    </form>
  );
}

export function DeleteExpenseButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="حذف المصروف" title="حذف المصروف" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"
      onClick={() => { if (window.confirm("حذف هذا المصروف؟")) start(async () => { const r = await deleteExpense(id); if (!r.ok) toast.error(r.error ?? "تعذّر الحذف"); router.refresh(); }); }}>
      <Trash2 className="size-4" />
    </button>
  );
}

/** «إغلاق اليوم»: the cash counted in the drawer, kept with the difference from what is expected. */
export function CloseDayForm({ day, expected }: { day: string; expected: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [counted, setCounted] = useState(expected > 0 ? String(expected) : "");
  const [notes, setNotes] = useState("");
  const diff = (Number(counted.replace(/,/g, "")) || 0) - expected;
  return (
    <form data-testid="cashbox-close" className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]"
      onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await closeDay({ day, expected, counted: Number(counted.replace(/,/g, "")), notes }); if (!r.ok) return void toast.error(r.error ?? "تعذّر الإغلاق"); toast.success("أُغلق الصندوق"); router.refresh(); }); }}>
      <input value={counted} onChange={(e) => setCounted(e.target.value)} inputMode="numeric" placeholder="المعدود نقداً" required aria-label="المعدود نقداً" className={field} />
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظة (اختياري)" aria-label="ملاحظة الإغلاق" className={field} />
      <button type="submit" disabled={pending} className={btn}><Lock className="size-4" /> إغلاق اليوم</button>
      <p className="text-xs text-muted sm:col-span-3">
        اعدد النقد في الصندوق واكتبه؛ يُحفظ مع المتوقع ({expected.toLocaleString("en-US")}){counted ? <> — الفرق: <b className={diff < 0 ? "text-red-600" : diff > 0 ? "text-amber-600" : "text-brand-dark"}>{diff.toLocaleString("en-US")}</b></> : null}. يستطيع المدير إعادة فتح اليوم لاحقاً.
      </p>
    </form>
  );
}

export function ReopenDayButton({ day }: { day: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} data-testid="cashbox-reopen" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas"
      onClick={() => { if (window.confirm("إعادة فتح صندوق هذا اليوم؟")) start(async () => { const r = await reopenDay(day); if (!r.ok) toast.error(r.error ?? "تعذّر"); router.refresh(); }); }}>
      <LockOpen className="size-4" /> إعادة فتح
    </button>
  );
}
