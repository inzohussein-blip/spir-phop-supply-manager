"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileSignature, Search, Plus, Ban, Trash2 } from "lucide-react";
import { getQuotes, quoteState, QUOTE_LABEL, cancelQuote, deleteQuote, quoteSaleRef, type QuoteState } from "@/lib/supply/quotes";
import { money } from "@/lib/utils";

const TONE: Record<QuoteState, string> = { open: "bg-sky-50 text-sky-700", converted: "bg-teal-50 text-brand-dark", cancelled: "bg-canvas text-muted", expired: "bg-amber-50 text-amber-800" };

/** «عروض الأسعار»: open, converted, expired — open on the board, PDF/WhatsApp, cancel. */
export default function StationQuotesPage() {
  const [tick, setTick] = useState(0);
  const list = useMemo(() => [...getQuotes()].sort((a, b) => b.created_at - a.created_at), [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState("");
  const [st, setSt] = useState<QuoteState | "all" | "rep">("all");
  // ?show=rep (the rep orders on the dashboard / side menu) — read once mounted.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (new URLSearchParams(window.location.search).get("show") === "rep") setSt("rep"); }, []);
  const shown = list.filter((x) => (!q.trim() || x.lab_name.includes(q.trim()) || x.quote_ref.includes(q.trim())) && (st === "all" || (st === "rep" ? x.origin === "rep" && quoteState(x) === "open" : quoteState(x) === st)));
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><FileSignature className="size-6" /> عروض الأسعار</h1>
          <p className="mt-1 text-sm text-muted">عرض السعر وطلب المندوب لا يُخصمان من المخزن؛ عند موافقة المختبر افتحه في لوحة البيع واضغط «تحويل إلى فاتورة».</p>
        </div>
        <Link href="/station?new=quote" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus className="size-4" /> عرض سعر جديد</Link>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-line bg-surface px-3">
          <Search className="size-4 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالمختبر أو رقم العرض…" className="w-full bg-transparent py-2 text-sm outline-none" />
        </div>
        <select value={st} onChange={(e) => setSt(e.target.value as QuoteState | "all" | "rep")} aria-label="الحالة" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <option value="all">كل العروض</option>
          <option value="rep">طلبات المندوبين المفتوحة</option>
          {(Object.keys(QUOTE_LABEL) as QuoteState[]).map((k) => <option key={k} value={k}>{QUOTE_LABEL[k]}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
        <table className="w-full min-w-[720px] text-sm" data-testid="quotes-list">
          <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">التاريخ</th><th className="px-4 py-3 font-medium">الرقم</th><th className="px-4 py-3 font-medium">المختبر</th><th className="px-4 py-3 font-medium">الصافي</th><th className="px-4 py-3 font-medium">الحالة</th><th className="px-4 py-3 font-medium">إجراءات</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">لا عروض</td></tr>}
            {shown.map((x) => {
              const state = quoteState(x);
              return (
                <tr key={x.id} data-quote={x.lab_name} className="border-b border-line last:border-0 hover:bg-canvas">
                  <td className="px-4 py-3 tabular-nums text-muted">{x.date}<div className="text-[11px]">حتى {x.valid_until}</div></td>
                  <td className="px-4 py-3 font-mono text-xs" dir="ltr">{x.quote_ref}</td>
                  <td className="px-4 py-3 font-medium">{x.lab_name}{x.origin === "rep" && <span className="ms-1 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700" data-testid="rep-order-badge">طلب مندوب{x.rep ? `: ${x.rep}` : ""}</span>}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums">{money(x.net_total)}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[state]}`}>{QUOTE_LABEL[state]}{state === "converted" && quoteSaleRef(x) ? ` ${quoteSaleRef(x)}` : ""}</span></td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
                    <Link href={`/station?quote=${x.id}`} className="rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas">فتح</Link>
                    <Link href={`/station/quote/${x.id}`} className="rounded-lg border border-line px-3 py-1 text-xs hover:bg-canvas">PDF / واتساب</Link>
                    {state === "open" && <button onClick={async () => { await cancelQuote(x.id); setTick((n) => n + 1); }} aria-label="إلغاء العرض" className="grid size-7 place-items-center rounded-lg border border-line hover:bg-canvas"><Ban className="size-4" /></button>}
                    <button onClick={async () => { if (window.confirm("حذف العرض نهائياً؟")) { await deleteQuote(x.id); setTick((n) => n + 1); } }} aria-label="حذف العرض" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
