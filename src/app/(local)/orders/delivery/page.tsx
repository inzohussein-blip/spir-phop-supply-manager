"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Truck, Plus, Pencil, Trash2, X, Coins, Printer, ReceiptText } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getCouriers, saveCourier, deleteCourier, courierBalances, settleCourier, getSettlements, remaining, type Courier, type Settlement,
} from "@/lib/orders/store";
import { PageTitle, Panel, StageBadge, iqd, inp, btn, btnGhost } from "@/components/orders/ui";

const empty = { name: "", phone: "", feeBaghdad: "", feeOther: "", notes: "" };
type Balance = ReturnType<typeof courierBalances>[number];

/** «التوصيل والتحصيل»: the delivery companies, the money each one holds, handing it over, and the statements of past hand-overs. */
export default function DeliveryPage() {
  const [list, setList] = useState<Courier[]>([]);
  const [bal, setBal] = useState<Balance[]>([]);
  const [history, setHistory] = useState<Settlement[]>([]);
  const [f, setF] = useState({ ...empty });
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [printing, setPrinting] = useState<Settlement | null>(null);
  const reload = () => { setList(getCouriers()); setBal(courierBalances()); setHistory(getSettlements()); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
  useEffect(() => { reload(); }, []);

  function submit() {
    const r = saveCourier({ id: editId ?? undefined, name: f.name, phone: f.phone, feeBaghdad: Number(f.feeBaghdad) || 0, feeOther: Number(f.feeOther) || 0, notes: f.notes });
    if (!r.ok) { setErr(r.error ?? ""); return; }
    setF({ ...empty }); setEditId(null); setErr(""); reload();
  }
  function print(st: Settlement) {
    setPrinting(st);
    setTimeout(() => { window.print(); setPrinting(null); }, 50);
  }

  return (
    <div>
      <div className={cn(printing && "print:hidden")}>
        <PageTitle icon={<Truck />} title="التوصيل والتحصيل" subtitle="شركات التوصيل وأجورها، والمبالغ التي عند كل شركة (الدفع عند الاستلام)، وتسليمها مع كشف لكل تسوية." />
        {msg && <p className="mb-3 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark" data-testid="delivery-msg">{msg}</p>}

        <div className="mb-5 grid gap-4 lg:grid-cols-2">
          {bal.filter((b) => b.orders.length || b.returns.length).map((b) => (
            <CourierBox key={[b.courier.id, ...b.orders.map((o) => `${o.id}:${o.status}`), ...b.returns.map((o) => o.id)].join("|")} b={b} onDone={(st) => { setMsg(`سُجّلت تسوية ${st.courierName}: ${st.refs.length} طلب — استلمنا ${iqd(st.received)}${st.received !== st.expected ? ` (المتوقع ${iqd(st.expected)}، الفرق ${iqd(st.received - st.expected)})` : ""}.`); reload(); }} onError={setMsg} />
          ))}
          {!bal.some((b) => b.orders.length || b.returns.length) && <p className="text-sm text-muted lg:col-span-2">لا مبالغ عند شركات التوصيل الآن.</p>}
        </div>

        <Panel title="كشوف التسويات" icon={<ReceiptText className="size-4 text-teal-600" />} className="mb-5" testid="settlements">
          {history.length === 0 ? <p className="text-sm text-muted">لم تُسجَّل تسوية بعد. عند استلام المبلغ من شركة التوصيل اختر طلباتها أعلاه واضغط «تسوية».</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-right text-muted"><tr><th className="py-1 font-medium">التاريخ</th><th className="py-1 font-medium">الشركة</th><th className="py-1 font-medium">طلبات</th><th className="py-1 font-medium">مبالغ الاستلام</th><th className="py-1 font-medium">الأجور</th><th className="py-1 font-medium">المتوقع</th><th className="py-1 font-medium">المستلم</th><th /></tr></thead>
                <tbody>{history.map((s) => (
                  <tr key={s.id} className="border-t border-line" data-testid="settlement-row">
                    <td className="py-1.5 tabular-nums">{s.date}</td><td>{s.courierName}</td><td className="tabular-nums">{s.refs.length}</td>
                    <td className="tabular-nums">{iqd(s.cod)}</td><td className="tabular-nums">{iqd(s.fees + s.returnFees)}</td><td className="tabular-nums">{iqd(s.expected)}</td>
                    <td className={cn("tabular-nums font-semibold", s.received < s.expected ? "text-red-600" : "")}>{iqd(s.received)}</td>
                    <td><button onClick={() => print(s)} className={btnGhost} aria-label="طباعة الكشف"><Printer className="size-4" /></button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title={editId ? "تعديل شركة توصيل" : "إضافة شركة توصيل"} className="mb-4" actions={editId && <button onClick={() => { setEditId(null); setF({ ...empty }); }} className="inline-flex items-center gap-1 text-xs text-muted"><X className="size-3.5" /> إلغاء</button>}>
          <div className="grid gap-3 sm:grid-cols-5">
            <label className="text-sm font-medium sm:col-span-2">الاسم *<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`mt-1 ${inp}`} aria-label="اسم شركة التوصيل" /></label>
            <label className="text-sm font-medium">الهاتف<input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} dir="ltr" className={`mt-1 ${inp}`} /></label>
            <label className="text-sm font-medium">أجرتها في بغداد<input value={f.feeBaghdad} onChange={(e) => setF({ ...f, feeBaghdad: e.target.value })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label="أجرة بغداد" /></label>
            <label className="text-sm font-medium">أجرتها في المحافظات<input value={f.feeOther} onChange={(e) => setF({ ...f, feeOther: e.target.value })} inputMode="numeric" className={`mt-1 ${inp}`} aria-label="أجرة المحافظات" /></label>
          </div>
          {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
          <button onClick={submit} className={`${btn} mt-3`} data-testid="courier-save"><Plus className="size-4" /> {editId ? "حفظ" : "إضافة"}</button>
        </Panel>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">الشركة</th><th className="px-4 py-3 font-medium">الهاتف</th><th className="px-4 py-3 font-medium">بغداد</th><th className="px-4 py-3 font-medium">المحافظات</th><th /></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">لا شركات توصيل بعد.</td></tr>}
              {list.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{c.name}</td><td className="px-4 py-3" dir="ltr">{c.phone || "—"}</td>
                  <td className="px-4 py-3 tabular-nums">{iqd(c.feeBaghdad)}</td><td className="px-4 py-3 tabular-nums">{iqd(c.feeOther)}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1">
                    <button onClick={() => { setEditId(c.id); setF({ name: c.name, phone: c.phone, feeBaghdad: String(c.feeBaghdad), feeOther: String(c.feeOther), notes: c.notes }); }} className={btnGhost} aria-label="تعديل"><Pencil className="size-4" /></button>
                    <button onClick={() => { if (window.confirm(`حذف «${c.name}»؟`)) { deleteCourier(c.id); reload(); } }} className={`${btnGhost} text-red-600`} aria-label="حذف"><Trash2 className="size-4" /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {printing && <Statement st={printing} />}
    </div>
  );
}

/** One courier: its parcels out, delivered (cash to hand over) and returned (fee to pay); pick some and settle. */
function CourierBox({ b, onDone, onError }: { b: Balance; onDone: (st: Settlement) => void; onError: (m: string) => void }) {
  const settleable = [...b.orders.filter((o) => o.status === "delivered"), ...b.returns];
  const [picked, setPicked] = useState<Set<string>>(() => new Set(settleable.map((o) => o.id)));
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = settleable.filter((o) => picked.has(o.id));
  const expected = chosen.reduce((a, o) => a + (o.status === "delivered" ? remaining(o) : 0) - (o.courierFee ?? 0), 0);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function settle() {
    setBusy(true);
    const r = await settleCourier(b.courier.id, [...picked], received.trim() ? Number(received.replace(/[^\d-]/g, "")) : undefined);
    setBusy(false);
    if (!r.ok || !r.settlement) { onError(r.error ?? "تعذّر"); return; }
    setReceived("");
    onDone(r.settlement);
  }

  const row = (o: Balance["orders"][number], fee?: boolean) => (
    <li key={o.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1">
      {(o.status === "delivered" || o.status === "returned") ? <input type="checkbox" checked={picked.has(o.id)} onChange={() => toggle(o.id)} className="size-4" aria-label={`تسوية ${o.ref}`} /> : <span className="size-4" />}
      <Link href={`/orders/view?id=${o.id}`} className="font-mono text-xs underline" dir="ltr">{o.ref}</Link>
      <span className="flex-1 truncate">{o.customer.name} · {o.customer.city}</span>
      <StageBadge status={o.status} />
      <span className="tabular-nums">{fee ? `− ${iqd(o.courierFee ?? 0)}` : iqd(remaining(o))}</span>
    </li>
  );
  return (
    <Panel title={b.courier.name} icon={<Coins className="size-4 text-teal-600" />} testid="courier-balance">
      <p className="mb-2 text-sm">عندهم: <b className="tabular-nums">{iqd(b.cod)}</b> <span className="text-xs text-muted">· أجورهم {iqd(b.fees)}{b.returnFees ? ` · أجور المرتجعات ${iqd(b.returnFees)}` : ""} · جاهز للتسليم الآن <b>{iqd(b.due)}</b></span></p>
      <ul className="flex flex-col gap-1 text-sm">{b.orders.map((o) => row(o))}</ul>
      {b.returns.length > 0 && <>
        <div className="mt-3 mb-1 text-xs font-semibold text-red-700">مرتجعات (أجرتها علينا)</div>
        <ul className="flex flex-col gap-1 text-sm">{b.returns.map((o) => row(o, true))}</ul>
      </>}
      {settleable.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <div className="text-sm">المتوقع للطلبات المختارة: <b className="tabular-nums" data-testid="settle-expected">{iqd(expected)}</b></div>
          <label className="ms-auto text-xs">المستلم فعلاً<input value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(expected)} inputMode="numeric" className={`mt-1 ${inp} w-32`} aria-label="المبلغ المستلم" /></label>
          <button onClick={settle} disabled={busy || !chosen.length} className={btn} data-testid="courier-settle">تسوية ({chosen.length})</button>
        </div>
      )}
    </Panel>
  );
}

/** A printable statement of one hand-over. */
function Statement({ st }: { st: Settlement }) {
  return (
    <div className="hidden print:block" data-testid="statement">
      <h1 className="mb-1 text-xl font-bold">كشف تسوية — {st.courierName}</h1>
      <p className="mb-4 text-sm">التاريخ: {st.date}</p>
      <table className="mb-4 w-full border-collapse text-sm">
        <thead><tr className="border-b"><th className="py-1 text-right">#</th><th className="py-1 text-right">رقم الطلب</th></tr></thead>
        <tbody>{st.refs.map((r, i) => <tr key={r} className="border-b"><td className="py-1">{i + 1}</td><td className="py-1" dir="ltr">{r}</td></tr>)}</tbody>
      </table>
      <dl className="grid w-80 grid-cols-[1fr_auto] gap-y-1 text-sm">
        <dt>مبالغ الاستلام</dt><dd>{iqd(st.cod)}</dd>
        <dt>أجور التوصيل</dt><dd>− {iqd(st.fees)}</dd>
        {st.returnFees > 0 && <><dt>أجور المرتجعات</dt><dd>− {iqd(st.returnFees)}</dd></>}
        <dt className="font-bold">المتوقع</dt><dd className="font-bold">{iqd(st.expected)}</dd>
        <dt className="font-bold">المستلم</dt><dd className="font-bold">{iqd(st.received)}</dd>
        {st.received !== st.expected && <><dt>الفرق</dt><dd>{iqd(st.received - st.expected)}</dd></>}
      </dl>
      <p className="mt-10 text-sm">توقيع المستلم: ____________ &nbsp;&nbsp; توقيع شركة التوصيل: ____________</p>
    </div>
  );
}
