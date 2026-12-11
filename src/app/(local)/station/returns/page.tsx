"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Undo2, Search, Trash2, Printer } from "lucide-react";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { deleteReturn, getLabs, getReturns, getSales, getSettings, returnable, saleRef, type Sale, type SaleReturn } from "@/lib/supply/store";
import { ReturnDialog } from "@/components/station/ReturnDialog";
import { getPrefs, printExtras } from "@/lib/supply/prefs";
import { fillTemplate } from "@/lib/settings-shared";
import { money } from "@/lib/utils";

/** «المرتجعات»: items given back from invoices — the return note (print, PDF, WhatsApp), undo. */
export default function StationReturnsPage() {
  const [tick, setTick] = useState(0);
  const list = useMemo(() => [...getReturns()].sort((a, b) => b.created_at - a.created_at), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<SaleReturn | null>(null);
  const [msg, setMsg] = useState("");
  // «مرتجع جديد» here: find the invoice by its number or lab, then pick what comes back.
  const [find, setFind] = useState("");
  const [from, setFrom] = useState<Sale | null>(null);
  const found = useMemo(() => {
    const t = find.trim();
    if (!t) return [];
    return getSales().filter((x) => x.status === "done" && returnable(x).some((n) => n > 0) && (saleRef(x).includes(t) || x.lab_name.includes(t)))
      .sort((a, b) => b.created_at - a.created_at).slice(0, 8);
  }, [find, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = list.filter((r) => !q.trim() || r.lab_name.includes(q.trim()) || r.return_ref.includes(q.trim()) || r.sale_ref.includes(q.trim()));
  const s = getSettings();

  async function undo(r: SaleReturn) {
    if (!window.confirm(`حذف المرتجع ${r.return_ref}؟ تخرج منتجاته من المخزن مرة أخرى.`)) return;
    const res = await deleteReturn(r.id);
    setMsg(res.ok ? "حُذف المرتجع." : res.error ?? "تعذّر الحذف");
    if (sel?.id === r.id) setSel(null);
    setTick((n) => n + 1);
  }

  return (
    <div>
      <div className="no-print mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Undo2 className="size-6" /> المرتجعات</h1>
        <p className="mt-1 text-sm text-muted">المنتجات المرتجعة من الفواتير: تعود إلى المخزن (إلى دفعاتها)، وقيمتها تُخصم من رصيد الزبون أو تُعاد نقداً.</p>
        <div className="mt-3 rounded-xl border border-dashed border-line bg-surface px-4 py-3 text-sm" data-testid="return-how">
          <div className="mb-2 flex items-center gap-1.5 font-semibold"><Undo2 className="size-4 text-brand" /> مرتجع جديد</div>
          <div className="flex min-w-56 items-center gap-2 rounded-lg border border-line bg-surface px-3">
            <Search className="size-4 text-muted" />
            <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="رقم الفاتورة أو اسم الزبون…" aria-label="فاتورة المرتجع" data-testid="return-find" className="w-full bg-transparent py-2 text-sm outline-none" />
          </div>
          {find.trim() && (
            found.length === 0 ? <p className="mt-2 text-xs text-muted">لا فاتورة مطابقة فيها منتجات يمكن إرجاعها.</p> : (
              <ul className="mt-2 flex flex-col gap-1" data-testid="return-found">
                {found.map((x) => (
                  <li key={x.id}>
                    <button type="button" onClick={() => setFrom(x)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-right hover:bg-canvas">
                      <span className="font-mono text-xs" dir="ltr">{saleRef(x)}</span>
                      <span className="flex-1 truncate font-medium">{x.lab_name}</span>
                      <span className="text-xs text-muted tabular-nums">{x.sale_date}</span>
                      <b className="tabular-nums">{money(x.net_total)}</b>
                      <span className="rounded-lg bg-brand px-2 py-0.5 text-xs font-semibold text-white">اختيار</span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
          <p className="mt-2 text-xs text-muted">أو افتح الفاتورة من <Link href="/station/sales" className="text-brand-dark underline">الفواتير</Link> واضغط «مرتجع».</p>
        </div>
      </div>
      <div className="no-print mb-3 flex min-w-56 items-center gap-2 rounded-lg border border-line bg-surface px-3">
        <Search className="size-4 text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالزبون أو رقم المرتجع أو الفاتورة…" className="w-full bg-transparent py-2 text-sm outline-none" />
      </div>
      {msg && <p className="no-print mb-3 text-sm text-brand-dark" role="status">{msg}</p>}
      <div className="no-print overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[680px] text-sm" data-testid="returns-list">
          <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">التاريخ</th><th className="px-4 py-3 font-medium">الرقم</th><th className="px-4 py-3 font-medium">الزبون</th><th className="px-4 py-3 font-medium">الفاتورة</th><th className="px-4 py-3 font-medium">القيمة</th><th className="px-4 py-3 font-medium">إجراءات</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">لا مرتجعات — المرتجع يُنشأ من صفحة الفاتورة بزر «مرتجع».</td></tr>}
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-canvas">
                <td className="px-4 py-3 tabular-nums text-muted">{r.date}</td>
                <td className="px-4 py-3 font-mono text-xs" dir="ltr">{r.return_ref}</td>
                <td className="px-4 py-3 font-medium">{r.lab_name}</td>
                <td className="px-4 py-3"><Link href={`/station/invoice/${r.sale_id}`} className="font-mono text-xs underline" dir="ltr">{r.sale_ref}</Link></td>
                <td className="px-4 py-3 font-semibold tabular-nums">{money(r.total)} <span className="text-[11px] font-normal text-muted">{r.refund === "credit" ? "من الرصيد" : "نقداً"}</span></td>
                <td className="px-4 py-3"><div className="flex gap-1">
                  <button onClick={() => setSel(r)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas"><Printer className="size-3.5" /> إشعار المرتجع</button>
                  <button onClick={() => undo(r)} aria-label="حذف المرتجع" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sel && (
        <div className="mt-4">
          <div className="no-print mb-3 flex justify-end">
            <DocActions fileName={`return-${sel.return_ref}`} phone={getLabs().find((l) => l.id === sel.lab_id)?.phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: `إشعار مرتجع ${sel.return_ref}`, company: s.companyName, lab: sel.lab_name })} />
          </div>
          <DocFrame>
            <TableDoc
              s={s}
              x={printExtras(getPrefs(), s)}
              title="إشعار مرتجع"
              meta={[["رقم المرتجع", sel.return_ref], ["التاريخ", sel.date], ["الزبون", sel.lab_name], ["عن الفاتورة", sel.sale_ref], ["القيمة", sel.refund === "credit" ? "تُخصم من الرصيد" : "أُعيدت نقداً"]]}
              cols={[{ key: "n", label: "#", width: 28 }, { key: "item", label: "المنتج" }, { key: "qty", label: "الكمية", align: "center" }, { key: "unit", label: "السعر", money: true }, { key: "amount", label: "المجموع", money: true }]}
              rows={sel.lines.map((l, i) => ({ n: i + 1, item: <>{l.item_name}{l.lots?.length ? <div style={{ fontSize: "0.82em", color: "#6b7280" }}>{l.lots.map((b) => `دفعة ${b.lot}`).join("، ")}</div> : null}</>, qty: l.qty, unit: l.unit_price, amount: l.amount }))}
              totals={[["قيمة المرتجع", sel.total, "strong"]]}
              notes={sel.note}
              signLeft={<div style={{ color: "#6b7280" }}>توقيع المستلم<div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} /></div>}
            />
          </DocFrame>
        </div>
      )}
      {from && <ReturnDialog sale={from} onClose={() => setFrom(null)} onDone={() => { setFrom(null); setFind(""); setMsg("حُفظ المرتجع."); setTick((n) => n + 1); }} />}
    </div>
  );
}
