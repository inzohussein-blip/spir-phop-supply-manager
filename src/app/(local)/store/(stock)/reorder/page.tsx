"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ShoppingBasket, Send, Printer } from "lucide-react";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { reorderSuggestions, getSuppliers, type ReorderRow } from "@/lib/supply/analytics";
import { addPurchase, purchaseTotal, uid } from "@/lib/purchasing/store";
import { getSettings } from "@/lib/supply/store";
import { getPrefs, printExtras } from "@/lib/supply/prefs";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";

/** «اقتراح الشراء»: what to order, grouped by supplier — a purchase order (PDF, WhatsApp) and an
 *  order in the purchasing station, received into the stock when it arrives. */
export default function StationReorderPage() {
  const prefs = getPrefs();
  const [tick, setTick] = useState(0);
  const rows = useMemo(() => reorderSuggestions(prefs.reorderCoverDays), [tick, prefs.reorderCoverDays]); // eslint-disable-line react-hooks/exhaustive-deps
  const suppliers = useMemo(() => getSuppliers(), []);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [sup, setSup] = useState<Record<string, string>>({});
  const [doc, setDoc] = useState<{ supplier: string; phone?: string; rows: (ReorderRow & { n: number })[] } | null>(null);
  const [msg, setMsg] = useState("");

  const supOf = (r: ReorderRow) => sup[r.item_id] ?? r.supplierId ?? "";
  const qtyOf = (r: ReorderRow) => Math.max(0, Math.round(Number(qty[r.item_id] ?? r.suggested) || 0));
  const groups = new Map<string, ReorderRow[]>();
  for (const r of rows) { const k = supOf(r); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const supName = (id: string) => suppliers.find((x) => x.id === id)?.name ?? "";

  function send(id: string, list: ReorderRow[]) {
    const items = list.filter((r) => qtyOf(r) > 0).map((r) => ({ name: r.name, qty: qtyOf(r), unitPrice: r.cost, itemId: r.item_id }));
    if (!items.length) return;
    const ok = addPurchase({ id: uid(), created_at: Date.now(), date: todayYmd(), supplierId: id || undefined, supplierName: supName(id) || undefined, items, total: purchaseTotal(items), paid: false, ordered: true, notes: "من اقتراح الشراء" });
    setMsg(ok ? `أُرسل الطلب إلى «المشتريات» (${items.length} منتج) — اضغط «استلام» هناك عند وصوله ليدخل المخزن.` : "تعذّر الحفظ");
    setTick((n) => n + 1);
  }
  const s = getSettings();

  return (
    <div>
      <div className="no-print mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><ShoppingBasket className="size-6" /> اقتراح الشراء</h1>
        <p className="mt-1 text-sm text-muted">المنتجات التي وصلت حدّها الأدنى أو لا تكفي مبيعات {prefs.reorderCoverDays} يوماً (حسب معدّل آخر 90 يوماً). عدّل الكمية والمورّد، ثم اطبع طلب الشراء أو أرسله إلى «المشتريات».</p>
      </div>
      {msg && <p className="no-print mb-3 text-sm text-brand-dark" role="status">{msg}</p>}
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-10 text-center text-sm text-muted">لا منتجات تحتاج إلى طلب الآن.</p>
      ) : (
        <div className="no-print flex flex-col gap-4">
          {[...groups].map(([id, list]) => (
            <div key={id || "none"} className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="reorder-group">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <b>{id ? supName(id) || "مورّد" : "بدون مورّد محدّد"}</b>
                <span className="text-xs text-muted">{list.length} منتج · {money(list.reduce((a, r) => a + qtyOf(r) * r.cost, 0))} د.ع تقريباً</span>
                <div className="ms-auto flex gap-2">
                  <button onClick={() => setDoc({ supplier: supName(id), phone: suppliers.find((x) => x.id === id)?.phone, rows: list.map((r) => ({ ...r, n: qtyOf(r) })) })} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas"><Printer className="size-4" /> طلب شراء</button>
                  <button onClick={() => send(id, list)} data-testid="reorder-send" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark"><Send className="size-4" /> إرسال إلى المشتريات</button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-right text-xs text-muted"><tr className="border-b border-line"><th className="py-2 font-medium">المنتج</th><th className="py-2 font-medium">الرصيد / الحد</th><th className="py-2 font-medium">البيع اليومي</th><th className="py-2 font-medium">الكمية المقترحة</th><th className="py-2 font-medium">المورّد</th></tr></thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.item_id} data-item={r.name} className="border-b border-line last:border-0">
                        <td className="py-2 pe-3"><div className="font-medium">{r.name}</div><div className="text-[11px] text-muted">{r.device ?? "بدون قسم"}</div></td>
                        <td className={`py-2 pe-3 tabular-nums ${r.qty <= r.min ? "font-semibold text-red-600" : ""}`}>{r.qty} / {r.min}</td>
                        <td className="py-2 pe-3 tabular-nums text-muted">{r.perDay.toFixed(1)}</td>
                        <td className="py-2 pe-3"><input value={qty[r.item_id] ?? String(r.suggested)} onChange={(e) => setQty({ ...qty, [r.item_id]: e.target.value })} inputMode="numeric" aria-label={`كمية ${r.name}`} className="w-24 rounded-lg border border-line bg-surface px-2 py-1.5 text-center text-sm tabular-nums" /></td>
                        <td className="py-2">
                          <select value={supOf(r)} onChange={(e) => setSup({ ...sup, [r.item_id]: e.target.value })} aria-label={`مورّد ${r.name}`} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
                            <option value="">—</option>
                            {suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {!suppliers.length && <p className="text-xs text-muted">أضف الموردين من <Link href="/store/suppliers" className="underline">المشتريات ← الموردون</Link> لتجميع الطلبات حسب المورّد.</p>}
        </div>
      )}
      {doc && (
        <div className="mt-6">
          <div className="no-print mb-3 flex justify-end"><DocActions fileName={`purchase-order-${todayYmd()}`} phone={doc.phone} countryCode={s.countryCode} message={`طلب شراء من ${s.companyName}`} /></div>
          <DocFrame>
            <TableDoc
              s={s}
              x={printExtras(prefs, s)}
              title="طلب شراء"
              meta={[["التاريخ", todayYmd()], ["إلى المورّد", doc.supplier || "—"], ["عدد المنتجات", String(doc.rows.filter((r) => r.n > 0).length)]]}
              cols={[{ key: "i", label: "#", width: 28 }, { key: "name", label: "المنتج" }, { key: "device", label: "القسم" }, { key: "qty", label: "الكمية المطلوبة", align: "center" }]}
              rows={doc.rows.filter((r) => r.n > 0).map((r, i) => ({ i: i + 1, name: r.name, device: r.device ?? "", qty: `${r.n} ${r.unit}` }))}
              signLeft={<div style={{ color: "#6b7280" }}>المورّد<div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} /></div>}
            />
          </DocFrame>
        </div>
      )}
    </div>
  );
}
