"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, PackageCheck, Plus, Save, Send, Trash2, Undo2, X } from "lucide-react";
import { addSupplierPayment, deleteSupplierPayment, receivePurchaseOrder, savePurchaseOrder, saveSupplier, setPurchaseOrderStatus, setSupplierActive } from "@/app/actions/purchasing";

const field = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
const ghost = "inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas disabled:opacity-50";
const num = (s: string) => Number(String(s).replace(/,/g, "")) || 0;

type Sup = { id?: string; name: string; phone: string | null; address: string | null; notes: string | null; opening_balance: number };

/** A supplier's details: new, or edited on its page. */
export function SupplierForm({ initial, onDone }: { initial?: Sup; onDone?: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const blank = { name: "", phone: "", address: "", notes: "", opening_balance: "" };
  const [v, setV] = useState(initial ? { name: initial.name, phone: initial.phone ?? "", address: initial.address ?? "", notes: initial.notes ?? "", opening_balance: String(initial.opening_balance || "") } : blank);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((c) => ({ ...c, [k]: e.target.value }));
  return (
    <form data-testid="supplier-form" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_0.8fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSupplier({ id: initial?.id, ...v, opening_balance: num(v.opening_balance) });
          if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
          toast.success(initial ? "حُفظ المورّد" : "أُضيف المورّد");
          if (!initial) setV(blank);
          onDone?.(); router.refresh();
        });
      }}>
      <input value={v.name} onChange={set("name")} required placeholder="اسم المورّد / الشركة" aria-label="اسم المورّد" className={field} />
      <input value={v.phone} onChange={set("phone")} placeholder="الهاتف" aria-label="هاتف المورّد" dir="ltr" className={field} />
      <input value={v.address} onChange={set("address")} placeholder="العنوان" aria-label="عنوان المورّد" className={field} />
      <input value={v.opening_balance} onChange={set("opening_balance")} inputMode="numeric" placeholder="رصيد سابق له" title="ما كان عليكم له قبل اللوحة" aria-label="الرصيد الافتتاحي" className={field} />
      <button type="submit" disabled={pending} className={btn}>{initial ? <><Save className="size-4" /> حفظ</> : <><Plus className="size-4" /> إضافة مورّد</>}</button>
      <input value={v.notes} onChange={set("notes")} placeholder="ملاحظات (المنتجات التي يورّدها، شروط الدفع…)" aria-label="ملاحظات المورّد" className={`${field} sm:col-span-2 lg:col-span-5`} />
    </form>
  );
}

export function SupplierActiveToggle({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} className={ghost} data-testid="supplier-active"
      onClick={() => start(async () => { await setSupplierActive(id, !active); router.refresh(); })}>
      {active ? "إيقاف التعامل" : "إعادة تفعيل"}
    </button>
  );
}

/** A payment made to the supplier (cash leaves the daily cash box). */
export function SupplierPaymentForm({ supplierId, day, balance }: { supplierId: string; day: string; balance: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ amount: "", method: "cash", date: day, note: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((c) => ({ ...c, [k]: e.target.value }));
  return (
    <form data-testid="supplier-pay-form" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[0.9fr_0.8fr_0.9fr_1.4fr_auto]"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addSupplierPayment({ supplier_id: supplierId, ...v, amount: num(v.amount) });
          if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
          toast.success("سُجّلت الدفعة"); setV((c) => ({ ...c, amount: "", note: "" })); router.refresh();
        });
      }}>
      <input value={v.amount} onChange={set("amount")} required inputMode="numeric" placeholder={balance > 0 ? `المبلغ (الرصيد ${balance.toLocaleString("en-US")})` : "المبلغ"} aria-label="مبلغ الدفعة" className={field} />
      <select value={v.method} onChange={set("method")} aria-label="طريقة الدفع" className={field}>
        <option value="cash">نقداً من الصندوق</option><option value="transfer">حوالة</option><option value="cheque">صك</option>
      </select>
      <input type="date" value={v.date} onChange={set("date")} aria-label="تاريخ الدفعة" className={field} />
      <input value={v.note} onChange={set("note")} placeholder="ملاحظة (رقم الحوالة، الفاتورة…)" aria-label="ملاحظة الدفعة" className={field} />
      <button type="submit" disabled={pending} className={btn}><Plus className="size-4" /> تسجيل دفعة</button>
    </form>
  );
}

export function DeleteSupplierPaymentButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label="حذف الدفعة" title="حذف الدفعة" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-red-50 hover:text-red-600"
      onClick={() => { if (window.confirm("حذف هذه الدفعة؟")) start(async () => { const r = await deleteSupplierPayment(id); if (!r.ok) toast.error(r.error ?? "تعذّر الحذف"); router.refresh(); }); }}>
      <Trash2 className="size-4" />
    </button>
  );
}

type PoLine = { item_id: string; qty: string; unit_cost: string };
/** A purchase order: the supplier, the expected date and the lines (prefilled from «اقتراح الشراء»). */
export function PoForm({ suppliers, items, initial }: {
  suppliers: { id: string; name: string }[];
  items: { id: string; name: string; cost: number; quantity: number }[];
  initial?: { id?: string; supplier_id?: string | null; expected_date?: string | null; notes?: string | null; lines: { item_id: string; qty: number; unit_cost: number }[] };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sup, setSup] = useState(initial?.supplier_id ?? "");
  const [expected, setExpected] = useState(initial?.expected_date ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [lines, setLines] = useState<PoLine[]>(initial?.lines.length ? initial.lines.map((l) => ({ item_id: l.item_id, qty: String(l.qty), unit_cost: String(l.unit_cost) })) : [{ item_id: "", qty: "", unit_cost: "" }]);
  const setLine = (i: number, k: keyof PoLine, x: string) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: x, ...(k === "item_id" ? { unit_cost: String(items.find((it) => it.id === x)?.cost ?? "") } : {}) } : l)));
  const total = lines.reduce((a, l) => a + num(l.qty) * num(l.unit_cost), 0);
  return (
    <form data-testid="po-form"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await savePurchaseOrder({ id: initial?.id, supplier_id: sup || null, expected_date: expected, notes, lines: lines.map((l) => ({ item_id: l.item_id, qty: num(l.qty), unit_cost: l.unit_cost })) });
          if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
          toast.success("حُفظ أمر الشراء");
          router.push(`/purchase-orders/${r.id}`); router.refresh();
        });
      }}>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <label className="text-xs text-muted">المورّد
          <select value={sup} onChange={(e) => setSup(e.target.value)} aria-label="مورّد الأمر" className={`mt-1 ${field}`}>
            <option value="">— بلا مورّد بعد —</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-muted">الوصول المتوقع<input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} aria-label="الوصول المتوقع" className={`mt-1 ${field}`} /></label>
        <label className="text-xs text-muted">ملاحظات<input value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="ملاحظات الأمر" className={`mt-1 ${field}`} /></label>
      </div>
      <div className="data-table overflow-x-auto">
        <table className="text-sm" data-testid="po-lines">
          <thead><tr><th>المنتج</th><th>الرصيد</th><th>الكمية</th><th>كلفة الوحدة</th><th>المجموع</th><th /></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="min-w-48"><select value={l.item_id} onChange={(e) => setLine(i, "item_id", e.target.value)} aria-label={`منتج السطر ${i + 1}`} className={field}>
                  <option value="">اختر…</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </select></td>
                <td className="tabular-nums text-muted">{items.find((it) => it.id === l.item_id)?.quantity ?? "—"}</td>
                <td><input value={l.qty} onChange={(e) => setLine(i, "qty", e.target.value)} inputMode="numeric" aria-label={`كمية السطر ${i + 1}`} className={`${field} w-24`} /></td>
                <td><input value={l.unit_cost} onChange={(e) => setLine(i, "unit_cost", e.target.value)} inputMode="decimal" aria-label={`كلفة السطر ${i + 1}`} className={`${field} w-32`} /></td>
                <td className="tabular-nums">{(num(l.qty) * num(l.unit_cost)).toLocaleString("en-US")}</td>
                <td><button type="button" aria-label="حذف السطر" className="text-muted hover:text-red-600" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))}><X className="size-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={ghost} data-testid="po-add-line" onClick={() => setLines((ls) => [...ls, { item_id: "", qty: "", unit_cost: "" }])}><Plus className="size-4" /> سطر</button>
        <span className="text-sm text-muted">الإجمالي التقديري: <b className="tabular-nums text-ink" data-testid="po-form-total">{total.toLocaleString("en-US")}</b></span>
        <button type="submit" disabled={pending} className={`${btn} ms-auto`} data-testid="po-save"><Save className="size-4" /> حفظ أمر الشراء</button>
      </div>
    </form>
  );
}

/** Send to the supplier / back to draft / cancel. */
export function PoStatusButtons({ id, status, received }: { id: string; status: string; received: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (s: "sent" | "draft" | "cancelled", ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    start(async () => { const r = await setPurchaseOrderStatus(id, s); if (!r.ok) return void toast.error(r.error ?? "تعذّر"); router.refresh(); });
  };
  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" && <button type="button" disabled={pending} className={btn} data-testid="po-send" onClick={() => go("sent")}><Send className="size-4" /> تعليم كمُرسل للمورّد</button>}
      {status === "sent" && received === 0 && <button type="button" disabled={pending} className={ghost} data-testid="po-to-draft" onClick={() => go("draft")}><Undo2 className="size-4" /> إرجاع لمسودة</button>}
      {["draft", "sent", "partial"].includes(status) && <button type="button" disabled={pending} className={`${ghost} text-red-600`} data-testid="po-cancel" onClick={() => go("cancelled", received ? "إلغاء المتبقي من الأمر؟ ما استُلم يبقى في المخزن." : "إلغاء أمر الشراء؟")}><Ban className="size-4" /> إلغاء</button>}
    </div>
  );
}

/** Receive what arrived of the order: quantity per line (the rest stays open), batch and expiry. */
export function PoReceiveForm({ poId, lines }: { poId: string; lines: { id: string; item_name: string; left: number; unit_cost: number }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState<Record<string, { qty: string; unit_cost: string; lot: string; expiry: string }>>(
    Object.fromEntries(lines.map((l) => [l.id, { qty: String(l.left), unit_cost: String(l.unit_cost), lot: "", expiry: "" }])));
  const [ref, setRef] = useState("");
  const [date, setDate] = useState("");
  const set = (id: string, k: "qty" | "unit_cost" | "lot" | "expiry", x: string) => setV((c) => ({ ...c, [id]: { ...c[id], [k]: x } }));
  return (
    <div data-testid="po-receive">
      <div className="data-table overflow-x-auto">
        <table className="text-sm">
          <thead><tr><th>المنتج</th><th>المتبقي</th><th>المستلم الآن</th><th>كلفة الوحدة</th><th>رقم الدفعة</th><th>الانتهاء</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} data-line={l.item_name}>
                <td>{l.item_name}</td><td className="tabular-nums">{l.left}</td>
                <td><input value={v[l.id].qty} onChange={(e) => set(l.id, "qty", e.target.value)} inputMode="numeric" aria-label={`المستلم ${l.item_name}`} className={`${field} w-20`} /></td>
                <td><input value={v[l.id].unit_cost} onChange={(e) => set(l.id, "unit_cost", e.target.value)} inputMode="decimal" aria-label={`كلفة ${l.item_name}`} className={`${field} w-28`} /></td>
                <td><input value={v[l.id].lot} onChange={(e) => set(l.id, "lot", e.target.value)} dir="ltr" aria-label={`دفعة ${l.item_name}`} className={`${field} w-28`} /></td>
                <td><input type="date" value={v[l.id].expiry} onChange={(e) => set(l.id, "expiry", e.target.value)} aria-label={`انتهاء ${l.item_name}`} className={`${field} w-40`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">رقم فاتورة المورّد<input value={ref} onChange={(e) => setRef(e.target.value)} aria-label="رقم فاتورة المورّد" className={`mt-1 ${field} w-44`} /></label>
        <label className="text-xs text-muted">تاريخ الاستلام<input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="تاريخ الاستلام" className={`mt-1 ${field} w-44`} /></label>
        <button type="button" disabled={pending} className={`${btn} ms-auto`} data-testid="po-receive-save"
          onClick={() => start(async () => {
            const r = await receivePurchaseOrder({ po_id: poId, ref, date, lines: lines.map((l) => ({ po_item_id: l.id, qty: num(v[l.id].qty), unit_cost: v[l.id].unit_cost, lot: v[l.id].lot, expiry: v[l.id].expiry })) });
            if (!r.ok) return void toast.error(r.error ?? "تعذّر الاستلام");
            toast.success("دخلت المخزن"); router.refresh();
          })}><PackageCheck className="size-4" /> استلام إلى المخزن</button>
      </div>
    </div>
  );
}
