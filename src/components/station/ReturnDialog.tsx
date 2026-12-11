"use client";

import { useState } from "react";
import { CheckSquare, Square, Undo2, X } from "lucide-react";
import { Modal, field } from "@/components/ui/Modal";
import { createReturn, returnable, saleRef, type Sale } from "@/lib/supply/store";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";

/** A return from one invoice: one item, several, or the whole invoice. Each line's box takes all
 *  that is left of it; a quantity can be typed instead. Its items go back to the stock (to their
 *  batches), and its value comes off the lab's balance or is paid back in cash. */
export function ReturnDialog({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: () => void }) {
  const left = returnable(sale);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [refund, setRefund] = useState<"credit" | "cash">(sale.pay === "credit" ? "credit" : "cash");
  const [date, setDate] = useState(todayYmd());
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const n = (i: number) => Math.max(0, Math.min(left[i], Math.round(Number(qty[i]) || 0)));
  const unit = (i: number) => (sale.lines[i].qty ? sale.lines[i].line_total / sale.lines[i].qty : 0);
  const total = sale.lines.reduce((a, _l, i) => a + unit(i) * n(i), 0);
  const chosen = sale.lines.filter((_l, i) => n(i) > 0).length;
  const open = left.filter((x) => x > 0).length;
  const all = open > 0 && sale.lines.every((_l, i) => !left[i] || n(i) === left[i]);
  const set = (next: Record<number, string>) => { setQty(next); setErr(""); };
  const toggle = (i: number) => set({ ...qty, [i]: n(i) === left[i] ? "" : String(left[i]) });
  const pickAll = () => set(Object.fromEntries(left.map((x, i) => [i, x ? String(x) : ""])));

  async function save() {
    if (!chosen) { setErr("اختر مادة واحدة على الأقل"); return; }
    setBusy(true);
    const r = await createReturn(sale.id, { lines: sale.lines.map((_l, i) => ({ line: i, qty: n(i) })).filter((x) => x.qty > 0), refund, date, note });
    setBusy(false);
    if (!r.ok) { setErr(r.error ?? "تعذّر الحفظ"); return; }
    onDone();
  }
  return (
    <Modal open wide onClose={onClose} title={`مرتجع من الفاتورة ${saleRef(sale)} — ${sale.lab_name}`}>
      <div className="flex flex-col gap-3" data-testid="return-dialog">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={pickAll} disabled={all} data-testid="return-all" className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-1.5 font-semibold text-brand-dark hover:bg-brand-light disabled:opacity-50">
            <Undo2 className="size-4" /> إرجاع الفاتورة كاملة
          </button>
          {chosen > 0 && (
            <button type="button" onClick={() => set({})} data-testid="return-clear" className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 hover:bg-canvas">
              <X className="size-4" /> إلغاء الاختيار
            </button>
          )}
          <span className="ms-auto text-xs text-muted">اضغط على المادة لإرجاعها كلها، أو اكتب الكمية.</span>
        </div>
        <table className="w-full text-sm">
          <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="w-8 py-2" /><th className="py-2 font-medium">المادة</th><th className="py-2 font-medium">المباع</th><th className="py-2 font-medium">المتبقي</th><th className="py-2 font-medium">الكمية المرتجعة</th><th className="py-2 font-medium">القيمة</th></tr></thead>
          <tbody>
            {sale.lines.map((l, i) => {
              const on = n(i) > 0;
              return (
                <tr key={i} data-return-line={l.item_name} className={`border-b border-line last:border-0 ${on ? "bg-brand-light/30" : ""} ${left[i] ? "" : "opacity-50"}`}>
                  <td className="py-2">
                    <button type="button" onClick={() => toggle(i)} disabled={!left[i]} aria-label={`إرجاع كل ${l.item_name}`} data-testid="return-pick" className="grid size-7 place-items-center rounded-md text-brand-dark hover:bg-canvas disabled:cursor-not-allowed">
                      {on && n(i) === left[i] ? <CheckSquare className="size-5" /> : <Square className={`size-5 ${on ? "text-brand" : "text-muted"}`} />}
                    </button>
                  </td>
                  <td className="py-2">
                    <button type="button" onClick={() => toggle(i)} disabled={!left[i]} className="text-right disabled:cursor-not-allowed">{l.item_name}</button>
                    {l.is_free && <span className="ms-1 rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">مجاني</span>}
                  </td>
                  <td className="py-2 tabular-nums">{l.qty}</td>
                  <td className="py-2 tabular-nums">{left[i] || "—"}</td>
                  <td className="py-2"><input value={qty[i] ?? ""} onChange={(e) => set({ ...qty, [i]: e.target.value })} disabled={!left[i]} inputMode="numeric" aria-label={`مرتجع ${l.item_name}`} className={`${field} w-24 text-center`} /></td>
                  <td className="py-2 tabular-nums text-muted">{on ? money(Math.round(unit(i) * n(i))) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-medium">قيمة المرتجع
            <select value={refund} onChange={(e) => setRefund(e.target.value as "credit" | "cash")} className={`mt-1 ${field}`}>
              <option value="credit">تُخصم من رصيد المختبر</option>
              <option value="cash">تُعاد نقداً</option>
            </select>
          </label>
          <label className="text-sm font-medium">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${field}`} /></label>
          <label className="text-sm font-medium">السبب / ملاحظة<input value={note} onChange={(e) => setNote(e.target.value)} className={`mt-1 ${field}`} /></label>
        </div>
        <div className="text-sm" data-testid="return-total">{chosen} مادة · قيمة المرتجع: <b className="tabular-nums">{money(Math.round(total))}</b> — تعود المواد إلى المخزن (إلى دفعاتها).</div>
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">إلغاء</button>
          <button onClick={save} disabled={busy} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60">حفظ المرتجع</button>
        </div>
      </div>
    </Modal>
  );
}
