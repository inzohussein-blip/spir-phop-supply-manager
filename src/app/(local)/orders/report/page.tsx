"use client";

import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { todayYmd } from "@/lib/local/util";
import { ordersReport, SOURCES } from "@/lib/orders/store";
import { PageTitle, Panel, Stat, iqd, inp } from "@/components/orders/ui";

/** «تقرير الطلبات»: a period's orders — sales and profit, by supplier, channel and kind. */
export default function OrdersReportPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [r, setR] = useState<ReturnType<typeof ordersReport> | null>(null);
  useEffect(() => {
    const t = todayYmd();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today's date and this device's data are read once the page is on screen
    setFrom(`${t.slice(0, 8)}01`); setTo(t);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- recomputed from this device's data when the period changes
  useEffect(() => { if (from && to) setR(ordersReport(from, to)); }, [from, to]);
  if (!r) return null;
  return (
    <div>
      <PageTitle icon={<BarChart3 />} title="تقرير الطلبات" subtitle="المبيعات والأرباح من الطلبات المسلَّمة، وحسب المورّد والقناة ونوع الطلب."
        actions={<div className="flex items-center gap-2 text-sm"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${inp} w-40`} aria-label="من" /> — <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${inp} w-40`} aria-label="إلى" /></div>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="الطلبات" value={r.orders} hint={`سُلّم ${r.delivered} · راجع ${r.returned} · ملغى ${r.cancelled}`} />
        <Stat label="المبيعات (المسلَّمة)" value={iqd(r.sales)} />
        <Stat label="الكلفة" value={iqd(r.cost)} />
        <Stat label="الربح" value={iqd(r.profit)} tone="text-emerald-700" hint={r.sales ? `${Math.round((r.profit / r.sales) * 100)}% من المبيعات` : undefined} />
        <Stat label="أجور شركات التوصيل" value={iqd(r.courierFees)} hint={`أجور التوصيل من الزبائن ${iqd(r.delivery)}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="حسب المورّد" testid="report-platforms">
          {r.byPlatform.length === 0 ? <p className="text-sm text-muted">لا طلبات من مورّدين في هذه الفترة.</p> : (
            <table className="w-full text-sm"><thead className="text-right text-muted"><tr><th className="py-1 font-medium">المورّد</th><th className="py-1 font-medium">طلبات</th><th className="py-1 font-medium">قطع</th><th className="py-1 font-medium">الكلفة</th><th className="py-1 font-medium">البيع</th></tr></thead>
              <tbody>{r.byPlatform.map((p) => <tr key={p.name} className="border-t border-line"><td className="py-1.5">{p.name}</td><td className="tabular-nums">{p.orders}</td><td className="tabular-nums">{p.pieces}</td><td className="tabular-nums">{iqd(p.cost)}</td><td className="tabular-nums">{iqd(p.sales)}</td></tr>)}</tbody></table>
          )}
        </Panel>
        <Panel title="حسب القناة">
          {r.byChannel.length === 0 ? <p className="text-sm text-muted">لا طلبات.</p> : (
            <ul className="flex flex-col gap-1 text-sm">{r.byChannel.map((c) => <li key={c.channel} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span>{c.label}</span><span className="tabular-nums"><b>{c.orders}</b> · {iqd(c.total)}</span></li>)}</ul>
          )}
          <div className="mt-4 mb-1 font-semibold">حسب نوع الطلب</div>
          <ul className="flex flex-col gap-1 text-sm">{r.bySource.map((x) => <li key={x.source} className="flex justify-between rounded-lg bg-canvas px-2 py-1"><span>{SOURCES[x.source].label}</span><b className="tabular-nums">{x.orders}</b></li>)}</ul>
        </Panel>
      </div>
    </div>
  );
}
