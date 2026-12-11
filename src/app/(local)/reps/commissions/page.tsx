"use client";

import { useMemo, useState } from "react";
import { Coins } from "lucide-react";
import { commissions, getRepsSettings } from "@/lib/reps/store";
import { todayYmd } from "@/lib/local/util";
import { money } from "@/lib/utils";
import { field } from "@/components/ui/Modal";

/** «العمولات»: each rep's month from the sales station's invoices that name them. */
export default function RepsCommissions() {
  const [month, setMonth] = useState(todayYmd().slice(0, 7));
  const rows = useMemo(() => commissions(month), [month]);
  const base = getRepsSettings().base;
  const total = rows.reduce((a, r) => a + r.commission, 0);
  return (
    <div className="flex max-w-6xl flex-col gap-4">
    <h1 className="flex items-center gap-2 text-2xl font-bold"><Coins className="size-6 text-brand" /> العمولات</h1>
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="font-bold">الشهر</div>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="الشهر" className={`${field} w-44`} />
        <span className="text-xs text-muted">تُحسب على {base === "profit" ? "الربح" : base === "collected" ? "المحصَّل" : "صافي المبيعات"} من فواتير محطة البيع التي تحمل اسم المندوب{getRepsSettings().subtractReturns ? " بعد طرح المرتجع" : ""} (الإعدادات تغيّر الأساس). تُطبَّق «عمولة بعد الهدف» حين يبلغ الصافي هدف المندوب.</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="reps-commissions">
        <thead className="text-xs text-muted"><tr className="border-b border-line text-start"><th className="p-2 text-start">المندوب</th><th className="p-2">الفواتير</th><th className="p-2">المبيعات</th><th className="p-2">المرتجع</th><th className="p-2">الصافي</th><th className="p-2">الربح</th><th className="p-2">المحصَّل</th><th className="p-2">الهدف</th><th className="p-2">النسبة</th><th className="p-2">العمولة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.rep.id} data-rep={r.rep.name} className="border-b border-line/60">
              <td className="p-2 font-medium">{r.rep.name}</td>
              <td className="p-2 text-center tabular-nums">{r.sales}</td>
              <td className="p-2 text-center tabular-nums">{money(r.gross)}</td>
              <td className="p-2 text-center tabular-nums text-red-600" data-testid="rep-returns">{r.returns ? money(r.returns) : "—"}</td>
              <td className="p-2 text-center tabular-nums">{money(r.net)}</td>
              <td className="p-2 text-center tabular-nums">{money(r.profit)}</td>
              <td className="p-2 text-center tabular-nums" data-testid="rep-collected">{money(r.collected)}</td>
              <td className="p-2 text-center" data-testid="rep-target">{r.target > 0 ? (
                <div className="min-w-24">
                  <div className="text-xs tabular-nums">{money(r.target)} · {r.progress}%</div>
                  <div className="mt-1 h-1.5 rounded-full bg-line"><div className={`h-1.5 rounded-full ${r.reached ? "bg-emerald-500" : "bg-brand"}`} style={{ width: `${r.progress}%` }} /></div>
                </div>
              ) : "—"}</td>
              <td className="p-2 text-center tabular-nums" data-testid="rep-rate">{r.rate}%{r.reached && r.rate !== r.rep.rate && <div className="text-[10px] text-emerald-700">بعد الهدف</div>}</td>
              <td className="p-2 text-center font-bold tabular-nums" data-testid="rep-commission">{money(r.commission)}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={10} className="p-4 text-center text-muted">لا مندوبين بعد.</td></tr>}
        </tbody>
        {rows.length > 0 && <tfoot><tr><td colSpan={9} className="p-2 text-end font-semibold">المجموع</td><td className="p-2 text-center font-bold tabular-nums">{money(total)}</td></tr></tfoot>}
      </table></div>
    </div>
    </div>
  );
}
