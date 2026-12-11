"use client";

import { useEffect, useState } from "react";
import { ListChecks } from "lucide-react";
import { money, CURRENCY } from "@/lib/utils";
import { useMandoob } from "@/components/mandoob/MandoobShell";
import { ERR, outbox, OUTBOX_EVENT, STATUS, type Pending } from "@/components/mandoob/shared";

/** «طلباتي»: every order the rep sent and where it stands at the company. */
export default function MandoobOrders() {
  const { me, code, reload } = useMandoob();
  // What waits on the phone (no connection when it was sent): listed first, as «لم يُرسل بعد».
  const [pending, setPending] = useState<Pending[]>([]);
  useEffect(() => {
    const upd = () => setPending(outbox().filter((p) => p.code === code && p.op === "order"));
    upd();
    window.addEventListener(OUTBOX_EVENT, upd);
    return () => window.removeEventListener(OUTBOX_EVENT, upd);
  }, [code]);
  const shown = pending.map((p) => {
    const labId = String(p.body.labId ?? "");
    const lines = (Array.isArray(p.body.lines) ? p.body.lines : []).map((x) => x as { itemId?: string; qty?: number }).map((x) => {
      const it = me.items.find((i) => i.id === x.itemId);
      const pr = me.prices[labId]?.[x.itemId ?? ""] ?? (it ? { price: it.price, pct: it.pct } : { price: 0, pct: 0 });
      const qty = Number(x.qty) || 0;
      return { name: it?.name ?? "؟", qty, total: Math.round(qty * pr.price * (1 - pr.pct / 100)) };
    });
    return { p, lab: me.labs.find((l) => l.id === labId)?.name ?? "", lines, total: lines.reduce((a, l) => a + l.total, 0) };
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fresh states once, when the page opens
  useEffect(() => { void reload(); }, []);
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-3 flex items-center gap-2 text-2xl font-bold"><ListChecks className="size-6 text-brand" /> طلباتي</h1>
      <ul className="flex flex-col gap-2" data-testid="mandoob-orders">
        {shown.map(({ p, lab, lines, total }) => (
          <li key={p.cid} data-order={lab} data-pending="1" className="rounded-2xl border border-dashed border-amber-400 bg-amber-50/60 p-3 text-sm">
            <div className="flex items-center gap-2">
              <b className="flex-1 truncate">{lab}</b>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.error ? "bg-red-50 text-red-700" : "bg-amber-100 text-amber-800"}`} data-testid="mandoob-order-status">{p.error ? "لم تقبله الشركة" : "لم يُرسل بعد"}</span>
            </div>
            <div className="mt-1 text-xs text-muted">{new Date(p.at).toLocaleString("ar-IQ-u-nu-latn")} · {lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</div>
            <div className="mt-1 font-semibold tabular-nums">{money(total)} {CURRENCY}</div>
            <div className="mt-1 text-xs text-amber-800">{p.error ? (ERR[p.error] ?? p.error) : "محفوظ على الهاتف — يُرسل تلقائياً عند عودة الاتصال."}</div>
          </li>
        ))}
        {me.orders.length === 0 && shown.length === 0 && <li className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">لا طلبات بعد.</li>}
        {me.orders.map((o) => (
          <li key={o.id} data-order={o.lab_name} className="rounded-2xl border border-line bg-surface p-3 text-sm shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2">
              <b className="flex-1 truncate">{o.lab_name}</b>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[o.status][1]}`} data-testid="mandoob-order-status">{STATUS[o.status][0]}</span>
            </div>
            <div className="mt-1 text-xs text-muted">{new Date(o.created_at).toLocaleString("ar-IQ-u-nu-latn")} · {o.lines.map((l) => `${l.name} × ${l.qty}`).join("، ")}</div>
            <div className="mt-1 font-semibold tabular-nums">{money(o.total)} {CURRENCY}</div>
            {o.status === "rejected" && o.reason && <div className="mt-1 text-xs text-red-700" data-testid="mandoob-order-reason">سبب الرفض: {o.reason}</div>}
            {o.ref && <div className="mt-1 text-xs text-brand-dark" data-testid="mandoob-order-ref">{o.status === "done" ? "الفاتورة" : "المرجع"}: <span dir="ltr">{o.ref}</span></div>}
          </li>
        ))}
      </ul>
    </div>
  );
}
