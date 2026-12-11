"use client";

import { useEffect } from "react";
import { Coins } from "lucide-react";
import { money, CURRENCY } from "@/lib/utils";
import { useMandoob } from "@/components/mandoob/MandoobShell";

/** «عمولتي»: the rep's month, as the company last published it. */
export default function MandoobCommission() {
  const { me, reload } = useMandoob();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fresh figures once, when the page opens
  useEffect(() => { void reload(); }, []);
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold"><Coins className="size-6 text-brand" /> عمولتي</h1>
      <div className="rounded-2xl border border-line bg-surface p-5 text-center shadow-[var(--shadow-card)]" data-testid="mandoob-commission">
        {me.commission ? (
          <>
            <div className="text-sm text-muted">عمولتك في {me.commission.month} ({me.commission.rate ?? me.rep.rate}% من {me.commission.base === "profit" ? "الربح" : me.commission.base === "collected" ? "المحصَّل" : "صافي المبيعات"})</div>
            <div className="mt-2 text-3xl font-bold tabular-nums text-brand-dark">{money(me.commission.commission)} <span className="text-base">{CURRENCY}</span></div>
            <div className="mt-2 text-sm text-muted">{me.commission.sales} فاتورة · صافي {money(me.commission.net)}{me.commission.returns ? ` (بعد مرتجع ${money(me.commission.returns)})` : ""}</div>
            {me.commission.collected !== undefined && <div className="mt-1 text-sm text-muted" data-testid="mandoob-collected">المحصَّل {money(me.commission.collected)}</div>}
            {(me.commission.target ?? 0) > 0 && (
              <div className="mt-4 text-start" data-testid="mandoob-target">
                <div className="flex justify-between text-sm"><span>هدف الشهر {money(me.commission.target!)}</span><b className={me.commission.reached ? "text-emerald-700" : ""}>{me.commission.progress ?? 0}%</b></div>
                <div className="mt-1 h-3 rounded-full bg-line"><div className={`h-3 rounded-full ${me.commission.reached ? "bg-emerald-500" : "bg-brand"}`} style={{ width: `${me.commission.progress ?? 0}%` }} /></div>
                <div className="mt-1 text-xs text-muted">
                  {me.commission.reached ? `بلغت الهدف — عمولتك الآن ${me.commission.rate}%` : `باقٍ ${money(Math.max(0, me.commission.target! - me.commission.net))}${(me.rep.bonusRate ?? 0) > 0 ? ` لتصبح عمولتك ${me.rep.bonusRate}%` : ""}`}
                </div>
              </div>
            )}
            <p className="mt-3 text-xs text-muted">كما نشرتها الشركة آخر مرة.</p>
          </>
        ) : <p className="text-sm text-muted">لم تنشر الشركة العمولات بعد.</p>}
      </div>
    </div>
  );
}
