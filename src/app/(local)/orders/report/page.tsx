"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { todayYmd } from "@/lib/local/util";
import { ordersReport, SOURCES } from "@/lib/orders/store";
import { PageTitle, Panel, Stat, iqd, inp, btnGhost } from "@/components/orders/ui";

type OrderSort = "best" | "worst";

/** «تقرير الطلبات»: a period's orders — sales and profit per order, per product and per supplier, by channel and kind. */
export default function OrdersReportPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [r, setR] = useState<ReturnType<typeof ordersReport> | null>(null);
  const [sort, setSort] = useState<OrderSort>("best");
  const [allOrders, setAllOrders] = useState(false);
  useEffect(() => {
    const t = todayYmd();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today's date and this device's data are read once the page is on screen
    setFrom(`${t.slice(0, 8)}01`); setTo(t);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- recomputed from this device's data when the period changes
  useEffect(() => { if (from && to) setR(ordersReport(from, to)); }, [from, to]);
  if (!r) return null;
  const orders = sort === "best" ? r.byOrder : [...r.byOrder].reverse();
  const shown = allOrders ? orders : orders.slice(0, 15);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const tone = (n: number) => (n < 0 ? "text-red-600" : "text-emerald-700");
  const deliveryNet = r.delivery - r.courierFees - r.returnLoss;
  return (
    <div>
      <PageTitle icon={<BarChart3 />} title="تقرير الطلبات" subtitle="الربح من الطلبات المسلَّمة: لكل طلب ولكل منتج ولكل مورّد، وما يبقى بعد أجور التوصيل والمرتجعات."
        actions={<div className="flex flex-wrap items-center gap-2 text-sm">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inp} w-40`} aria-label="من" /> — <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inp} w-40`} aria-label="إلى" />
          <button onClick={() => window.print()} className={cn(btnGhost, "print:hidden")}><Printer className="size-4" /> طباعة</button>
        </div>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="الطلبات" value={r.orders} hint={`سُلّم ${r.delivered} · راجع ${r.returned} · ملغى ${r.cancelled}`} />
        <Stat label="المبيعات (المسلَّمة)" value={iqd(r.sales)} />
        <Stat label="الكلفة" value={iqd(r.cost)} />
        <Stat label="ربح المنتجات" value={iqd(r.profit)} tone={tone(r.profit)} hint={`${pct(r.profit, r.sales)} من المبيعات`} />
        <Stat label="التوصيل والمرتجعات" value={iqd(deliveryNet)} tone={tone(deliveryNet)}
          hint={`من الزبائن ${iqd(r.delivery)} − أجور الشركات ${iqd(r.courierFees)} − أجور المرتجعات ${iqd(r.returnLoss)}`} />
        <div data-testid="report-net"><Stat label="صافي الربح" value={iqd(r.net)} tone={tone(r.net)} hint="ربح المنتجات بعد التوصيل والمرتجعات" /></div>
      </div>

      <Panel title="ربح كل طلب" testid="report-orders" className="mb-4"
        actions={<div className="flex gap-1 text-xs print:hidden">
          {([["best", "الأكثر ربحاً"], ["worst", "الأقل ربحاً"]] as [OrderSort, string][]).map(([k, label]) => (
            <button key={k} onClick={() => setSort(k)} className={cn("rounded-full px-3 py-1", sort === k ? "bg-brand text-white" : "border border-line")}>{label}</button>
          ))}
        </div>}>
        {r.byOrder.length === 0 ? <p className="text-sm text-muted">لا طلبات مسلَّمة في هذه الفترة.</p> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-right text-muted"><tr>
                  <th className="py-1 font-medium">الطلب</th><th className="py-1 font-medium">الزبون</th><th className="py-1 font-medium">البيع</th><th className="py-1 font-medium">الكلفة</th>
                  <th className="py-1 font-medium">ربح المنتجات</th><th className="py-1 font-medium">التوصيل − أجرة الشركة</th><th className="py-1 font-medium">الصافي</th>
                </tr></thead>
                <tbody>{shown.map((o) => (
                  <tr key={o.id} className="border-t border-line" data-testid="report-order">
                    <td className="py-1.5"><Link href={`/orders/view?id=${o.id}`} className="font-mono text-xs underline" dir="ltr">{o.ref}</Link><div className="text-[11px] text-muted">{o.date} · {SOURCES[o.source].label}</div></td>
                    <td className="py-1.5">{o.customer}</td>
                    <td className="tabular-nums">{iqd(o.sales)}</td><td className="tabular-nums">{iqd(o.cost)}</td>
                    <td className={cn("tabular-nums", tone(o.profit))}>{iqd(o.profit)} <span className="text-[11px] text-muted">{o.pct}%</span></td>
                    <td className="tabular-nums">{iqd(o.delivery - o.courierFee)}</td>
                    <td className={cn("font-semibold tabular-nums", tone(o.net))}>{iqd(o.net)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {orders.length > 15 && <button onClick={() => setAllOrders(!allOrders)} className="mt-2 text-xs text-brand-dark underline print:hidden">{allOrders ? "أقل" : `كل الطلبات (${orders.length})`}</button>}
          </>
        )}
      </Panel>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="ربح كل منتج" testid="report-products">
          {r.byProduct.length === 0 ? <p className="text-sm text-muted">لا منتجات مسلَّمة في هذه الفترة.</p> : (
            <table className="w-full text-sm"><thead className="text-right text-muted"><tr><th className="py-1 font-medium">المنتج</th><th className="py-1 font-medium">قطع</th><th className="py-1 font-medium">البيع</th><th className="py-1 font-medium">الربح</th></tr></thead>
              <tbody>{r.byProduct.slice(0, 20).map((p, i) => <tr key={`${p.name}-${i}`} className="border-t border-line"><td className="py-1.5">{p.name}</td><td className="tabular-nums">{p.qty}</td><td className="tabular-nums">{iqd(p.sales)}</td><td className={cn("tabular-nums", tone(p.profit))}>{iqd(p.profit)} <span className="text-[11px] text-muted">{pct(p.profit, p.sales)}</span></td></tr>)}</tbody></table>
          )}
        </Panel>
        <Panel title="حسب المورّد" testid="report-platforms">
          {r.byPlatform.length === 0 ? <p className="text-sm text-muted">لا طلبات من مورّدين في هذه الفترة.</p> : (
            <table className="w-full text-sm"><thead className="text-right text-muted"><tr><th className="py-1 font-medium">المورّد</th><th className="py-1 font-medium">طلبات</th><th className="py-1 font-medium">قطع</th><th className="py-1 font-medium">الكلفة</th><th className="py-1 font-medium">البيع</th><th className="py-1 font-medium">الربح</th></tr></thead>
              <tbody>{r.byPlatform.map((p) => <tr key={p.name} className="border-t border-line"><td className="py-1.5">{p.name}</td><td className="tabular-nums">{p.orders}</td><td className="tabular-nums">{p.pieces}</td><td className="tabular-nums">{iqd(p.cost)}</td><td className="tabular-nums">{iqd(p.sales)}</td><td className={cn("tabular-nums", tone(p.profit))}>{iqd(p.profit)}</td></tr>)}</tbody></table>
          )}
          <p className="mt-2 text-[11px] text-muted">يشمل الطلبات غير الملغاة في الفترة (حتى التي لم تُسلَّم بعد).</p>
        </Panel>
      </div>

      <Panel title="حسب القناة ونوع الطلب">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            {r.byChannel.length === 0 ? <p className="text-sm text-muted">لا طلبات.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{r.byChannel.map((c) => <li key={c.channel} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span>{c.label}</span><span className="tabular-nums"><b>{c.orders}</b> · {iqd(c.total)}</span></li>)}</ul>
            )}
          </div>
          <ul className="flex flex-col gap-1 text-sm">{r.bySource.map((x) => <li key={x.source} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span>{SOURCES[x.source].label}</span><b className="tabular-nums">{x.orders}</b></li>)}</ul>
        </div>
      </Panel>
    </div>
  );
}
