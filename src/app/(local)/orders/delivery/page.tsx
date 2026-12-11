"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Truck, Plus, Pencil, Trash2, X, Coins } from "lucide-react";
import { getCouriers, saveCourier, deleteCourier, courierBalances, markCollected, remaining, type Courier } from "@/lib/orders/store";
import { PageTitle, Panel, StageBadge, iqd, inp, btn, btnGhost } from "@/components/orders/ui";

const empty = { name: "", phone: "", feeBaghdad: "", feeOther: "", notes: "" };

/** «التوصيل والتحصيل»: the delivery companies, and the money each one holds for delivered parcels. */
export default function DeliveryPage() {
  const [list, setList] = useState<Courier[]>([]);
  const [bal, setBal] = useState<ReturnType<typeof courierBalances>>([]);
  const [f, setF] = useState({ ...empty });
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const reload = () => { setList(getCouriers()); setBal(courierBalances()); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data is read once the page is on screen
  useEffect(() => { reload(); }, []);

  function submit() {
    const r = saveCourier({ id: editId ?? undefined, name: f.name, phone: f.phone, feeBaghdad: Number(f.feeBaghdad) || 0, feeOther: Number(f.feeOther) || 0, notes: f.notes });
    if (!r.ok) { setErr(r.error ?? ""); return; }
    setF({ ...empty }); setEditId(null); setErr(""); reload();
  }
  async function settle(ids: string[]) {
    let n = 0;
    for (const id of ids) if ((await markCollected(id)).ok) n++;
    setMsg(`سُجّل تحصيل ${n} طلب (دفعات على فواتيرها).`);
    reload();
  }

  return (
    <div>
      <PageTitle icon={<Truck />} title="التوصيل والتحصيل" subtitle="شركات التوصيل وأجورها، والمبالغ التي عند كل شركة من الطلبات المسلَّمة (الدفع عند الاستلام)." />
      {msg && <p className="mb-3 rounded-lg bg-brand-light px-3 py-2 text-sm text-brand-dark">{msg}</p>}

      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        {bal.filter((b) => b.orders.length).map((b) => (
          <Panel key={b.courier.id} title={b.courier.name} icon={<Coins className="size-4 text-teal-600" />} testid="courier-balance"
            actions={<button onClick={() => settle(b.orders.filter((o) => o.status === "delivered").map((o) => o.id))} disabled={!b.orders.some((o) => o.status === "delivered")} className={btn} data-testid="courier-settle">تسوية المسلَّم</button>}>
            <p className="mb-2 text-sm">عندهم: <b className="tabular-nums">{iqd(b.cod)}</b> <span className="text-xs text-muted">· أجورهم {iqd(b.fees)} · الصافي لنا {iqd(b.cod - b.fees)}</span></p>
            <ul className="flex flex-col gap-1 text-sm">
              {b.orders.map((o) => (
                <li key={o.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1">
                  <Link href={`/orders/view?id=${o.id}`} className="font-mono text-xs underline" dir="ltr">{o.ref}</Link>
                  <span className="flex-1 truncate">{o.customer.name} · {o.customer.city}</span>
                  <StageBadge status={o.status} /><span className="tabular-nums">{iqd(remaining(o))}</span>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
        {!bal.some((b) => b.orders.length) && <p className="text-sm text-muted lg:col-span-2">لا مبالغ عند شركات التوصيل الآن.</p>}
      </div>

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
  );
}
