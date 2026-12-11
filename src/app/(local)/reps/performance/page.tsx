"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, TrendingDown, TrendingUp } from "lucide-react";
import { cachedEvents, cachedOrders, commissions, getReps, labInfo, pullEvents, pullOrders, type RepEvent, type RepOrder } from "@/lib/reps/store";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";
import { field } from "@/components/ui/Modal";

const prevMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 2, 1)); return d.toISOString().slice(0, 7); };
const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";

/** «الأداء»: each rep's month against the one before, the target, the money in, the visits and the labs left waiting. */
export default function RepsPerformance() {
  const [month, setMonth] = useState(todayYmd().slice(0, 7));
  const [orders, setOrders] = useState<RepOrder[]>([]);
  const [events, setEvents] = useState<RepEvent[]>([]);
  useEffect(() => {
    // This device's copy first, then what the company's database has now.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrders(cachedOrders()); setEvents(cachedEvents());
    void pullOrders().then((r) => setOrders(r.orders));
    void pullEvents().then((r) => setEvents(r.events));
  }, []);

  const rows = useMemo(() => {
    const now = commissions(month), before = new Map(commissions(prevMonth(month)).map((c) => [c.rep.id, c]));
    const reps = getReps();
    const info = labInfo(new Set(reps.flatMap((r) => r.labs)));
    return now.filter((c) => c.rep.active || c.sales > 0).map((c) => {
      const inMonth = <T extends { rep_id: string; created_at: string }>(l: T[]) => l.filter((x) => x.rep_id === c.rep.id && x.created_at.slice(0, 7) === month);
      const ords = inMonth(orders), evs = inMonth(events);
      const visits = evs.filter((e) => e.kind === "visit" && e.data.done !== false).length;
      const waiting = c.rep.labs.filter((id) => (info[id]?.due.length ?? 0) > 0).length;
      const prev = before.get(c.rep.id)?.net ?? 0;
      return { c, prev, change: prev > 0 ? Math.round(((c.net - prev) / prev) * 100) : null, orders: ords.length, rejected: ords.filter((o) => o.status === "rejected").length, visits, waiting, labs: c.rep.labs.length };
    }).sort((a, b) => b.c.net - a.c.net);
  }, [month, orders, events]);
  const top = rows[0]?.c.net ?? 0;

  return (
    <div className="flex max-w-6xl flex-col gap-4" data-testid="reps-performance">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex flex-1 items-center gap-2 text-2xl font-bold"><BarChart3 className="size-6 text-brand" /> الأداء</h1>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="الشهر" className={`${field} w-44`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(({ c, prev, change, orders: n, rejected, visits, waiting, labs }) => (
          <div key={c.rep.id} className={card} data-testid="perf-card" data-rep={c.rep.name}>
            <div className="mb-2 flex items-center gap-2">
              <div className="flex-1 font-bold">{c.rep.name}</div>
              {change !== null && <span className={`inline-flex items-center gap-1 text-xs font-semibold ${change >= 0 ? "text-emerald-700" : "text-red-600"}`} data-testid="perf-change">{change >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}{change}%</span>}
            </div>
            <div className="text-2xl font-bold tabular-nums" data-testid="perf-net">{money(c.net)}</div>
            <div className="text-xs text-muted">صافي الشهر · السابق {money(prev)}</div>
            <div className="mt-2 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-brand/60" style={{ width: `${top > 0 ? Math.round((c.net / top) * 100) : 0}%` }} /></div>
            {c.target > 0 && (
              <div className="mt-3" data-testid="perf-target">
                <div className="flex justify-between text-xs"><span>الهدف {money(c.target)}</span><b className={c.reached ? "text-emerald-700" : ""}>{c.progress}%</b></div>
                <div className="mt-1 h-2 rounded-full bg-line"><div className={`h-2 rounded-full ${c.reached ? "bg-emerald-500" : "bg-brand"}`} style={{ width: `${c.progress}%` }} /></div>
              </div>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted">الفواتير</dt><dd className="tabular-nums">{c.sales}</dd>
              <dt className="text-muted">المحصَّل</dt><dd className="tabular-nums" data-testid="perf-collected">{money(c.collected)}</dd>
              <dt className="text-muted">المرتجع</dt><dd className="tabular-nums">{money(c.returns)}</dd>
              <dt className="text-muted">طلبات الهاتف</dt><dd className="tabular-nums" data-testid="perf-orders">{n}{rejected > 0 && <span className="text-red-600"> ({rejected} مرفوض)</span>}</dd>
              <dt className="text-muted">الزيارات</dt><dd className="tabular-nums" data-testid="perf-visits">{visits}</dd>
              <dt className="text-muted">تحتاج زيارة</dt><dd className={`tabular-nums ${waiting ? "text-amber-700" : ""}`} data-testid="perf-waiting">{waiting} / {labs}</dd>
              <dt className="text-muted">العمولة</dt><dd className="font-bold tabular-nums">{money(c.commission)}</dd>
            </dl>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted">لا مندوبين بعد.</p>}
      </div>
    </div>
  );
}
