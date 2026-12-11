"use client";

import { useState } from "react";
import { Modal, field } from "@/components/ui/Modal";
import { addPayment, getLabs, type Payment } from "@/lib/supply/store";
import { todayYmd } from "@/lib/local/util";
import { money, CURRENCY } from "@/lib/utils";

/** Record a payment from a lab (سند قبض) — optionally for one invoice first. */
export function PaymentDialog({ labId, saleId, suggested = 0, balance, onClose, onDone }: {
  labId: string; saleId?: string; suggested?: number; balance?: number; onClose: () => void; onDone: (id: string) => void;
}) {
  const lab = getLabs().find((l) => l.id === labId);
  const [amount, setAmount] = useState(suggested > 0 ? String(suggested) : "");
  const [date, setDate] = useState(todayYmd());
  const [method, setMethod] = useState<Payment["method"]>("cash");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const r = await addPayment({ lab_id: labId, amount: Number(amount.replace(/,/g, "")), date, method, note, sale_id: saleId });
    setBusy(false);
    if (!r.ok || !r.id) { setErr(r.error ?? "تعذّر الحفظ"); return; }
    onDone(r.id);
  }

  return (
    <Modal open onClose={onClose} title={`تسجيل دفعة — ${lab?.name ?? ""}`}>
      <div className="grid gap-3 sm:grid-cols-2" data-testid="payment-dialog">
        {balance != null && (
          <div className="rounded-lg bg-canvas px-3 py-2 text-sm sm:col-span-2">
            الرصيد المستحق: <b className="tabular-nums">{money(balance)} {CURRENCY}</b>
            {suggested > 0 && saleId && <span className="text-muted"> · المتبقي على الفاتورة: <b className="tabular-nums">{money(suggested)}</b></span>}
          </div>
        )}
        <label className="text-sm font-medium">المبلغ *
          <input value={amount} onChange={(e) => { setAmount(e.target.value); setErr(""); }} inputMode="numeric" autoFocus aria-label="المبلغ" className={`mt-1 ${field}`} />
        </label>
        <label className="text-sm font-medium">التاريخ<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`mt-1 ${field}`} /></label>
        <label className="text-sm font-medium">طريقة الدفع
          <select value={method} onChange={(e) => setMethod(e.target.value as Payment["method"])} className={`mt-1 ${field}`}>
            <option value="cash">نقداً</option>
            <option value="transfer">حوالة</option>
            <option value="cheque">صك</option>
          </select>
        </label>
        <label className="text-sm font-medium">ملاحظة<input value={note} onChange={(e) => setNote(e.target.value)} className={`mt-1 ${field}`} /></label>
        {err && <p className="text-sm text-red-600 sm:col-span-2">{err}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-canvas">إلغاء</button>
          <button type="button" disabled={busy} onClick={save} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">حفظ الدفعة</button>
        </div>
      </div>
    </Modal>
  );
}
