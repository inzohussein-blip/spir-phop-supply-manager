"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Plus, Package, Wrench } from "lucide-react";
import { quoteBoard, ticketBoard, moveQuote, moveTicket, QUOTE_STAGES, TICKET_STAGES, type QuoteCard, type TicketCard, type QuoteStage, type TicketStage } from "@/lib/supply/control";
import { useLocal } from "@/lib/supply/useLocal";
import { Avatar } from "@/components/charts/NewCharts";
import { money } from "@/lib/utils";

type Board = "quotes" | "tickets";
const FILTERS: Record<Board, { id: string; label: string }[]> = {
  quotes: [{ id: "all", label: "الكل" }, { id: "rep", label: "طلبات المندوبين" }, { id: "soon", label: "تنتهي قريباً" }, { id: "week", label: "هذا الأسبوع" }],
  tickets: [{ id: "all", label: "الكل" }, { id: "urgent", label: "عاجلة" }, { id: "old", label: "أقدم من 7 أيام" }, { id: "week", label: "هذا الأسبوع" }],
};
const when = (d: number) => (d === 0 ? "اليوم" : d === 1 ? "غداً" : d > 0 ? `خلال ${d} يوم` : `منذ ${-d} يوم`);

/**
 * «لوحة المهام» (the new green look): the quotes and the reps' orders, and the fault tickets, as
 * cards in stages. Drag a card to another stage, or use its menu. Turning a quote into an invoice
 * opens it on the sales board; closing a ticket asks what was done.
 */
export default function TasksPage() {
  const router = useRouter();
  const [board, setBoard] = useState<Board>("quotes");
  const [filter, setFilter] = useState("all");
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const load = useCallback(() => ({ quotes: quoteBoard(), tickets: ticketBoard() }), []);
  const [data, reload] = useLocal(load);

  const stagesOf = board === "quotes" ? QUOTE_STAGES : TICKET_STAGES;
  const cards = useMemo(() => {
    if (!data) return [] as (QuoteCard | TicketCard)[];
    if (board === "quotes") return data.quotes.filter((c) => filter === "rep" ? c.rep_order : filter === "soon" ? c.stage !== "done" && c.days <= 3 : filter === "week" ? c.days >= 0 && c.days <= 7 : true);
    return data.tickets.filter((c) => filter === "urgent" ? c.urgent : filter === "old" ? c.stage !== "done" && c.age > 7 : filter === "week" ? c.age <= 7 : true);
  }, [data, board, filter]);

  async function move(id: string, to: string) {
    if (board === "quotes") {
      if (to === "done") { if (window.confirm("تحويل العرض إلى فاتورة؟ سيفتح في لوحة البيع.")) router.push(`/station?quote=${id}`); return; }
      moveQuote(id, to as QuoteStage);
    } else {
      let fix: string | undefined;
      if (to === "done") { const f = window.prompt("ما الذي أُصلح؟", ""); if (f === null) return; fix = f; }
      const r = await moveTicket(id, to as TicketStage, fix);
      if (!r.ok) window.alert(r.error ?? "تعذّر النقل");
    }
    reload();
  }

  return (
    <div data-testid="tasks-page">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">لوحة المهام</h1>
          <p className="mt-1 text-sm text-muted">اسحب البطاقة إلى مرحلة أخرى، أو استعمل قائمتها لنقلها.</p>
        </div>
        <Link href={board === "quotes" ? "/station" : "/guide/service"} className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-brand to-brand-dark px-5 py-2.5 text-sm font-semibold text-white shadow-[0_8px_18px_-10px_var(--color-brand)]">
          <Plus className="size-4" /> {board === "quotes" ? "عرض سعر جديد" : "بلاغ جديد"}
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-surface p-1 shadow-[var(--shadow-card)]">
          {([["quotes", "الطلبات والعروض", Package], ["tickets", "بلاغات الصيانة", Wrench]] as const).map(([k, label, Icon]) => (
            <button key={k} type="button" data-testid={`board-${k}`} onClick={() => { setBoard(k); setFilter("all"); }}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold ${board === k ? "bg-gradient-to-b from-brand to-brand-dark text-white" : "text-muted"}`}><Icon className="size-4" /> {label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS[board].map((f) => (
            <button key={f.id} type="button" data-testid={`filter-${f.id}`} onClick={() => setFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs ${filter === f.id ? "bg-gradient-to-b from-brand to-brand-dark font-semibold text-white" : "text-muted hover:bg-surface"}`}>{f.label}</button>
          ))}
        </div>
        <span className="ms-auto text-xs text-muted"><b className="text-ink tabular-nums">{cards.length}</b> بطاقة معروضة</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" data-testid="kanban">
        {stagesOf.map((s) => {
          const mine = cards.filter((c) => c.stage === s.id);
          return (
            <section key={s.id} data-stage={s.id} data-testid={`col-${s.id}`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver((o) => (o === s.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain") || drag; setDrag(null); if (id && cards.find((c) => c.id === id)?.stage !== s.id) void move(id, s.id); }}
              className={`min-h-40 rounded-3xl p-3 transition-colors ${over === s.id ? "bg-brand-light ring-2 ring-brand/40" : "bg-canvas/60"}`}>
              <div className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold"><span className={`size-2 rounded-full ${s.tone}`} /> {s.label}<span className="ms-auto text-xs text-muted tabular-nums">{mine.length}</span></div>
              <div className="flex flex-col gap-3">
                {mine.map((c) => {
                  const q = board === "quotes" ? (c as QuoteCard) : null, t = board === "tickets" ? (c as TicketCard) : null;
                  return (
                    <article key={c.id} draggable data-card={c.ref} onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); setDrag(c.id); }} onDragEnd={() => setDrag(null)}
                      className={`cursor-grab rounded-2xl bg-surface p-3.5 shadow-[var(--shadow-card)] active:cursor-grabbing ${drag === c.id ? "opacity-60" : ""}`}>
                      <div className="flex items-center gap-1.5">
                        {q && q.devices.map((d) => <span key={d} className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">{d}</span>)}
                        {q?.rep_order && <span className="rounded-md bg-fuchsia-50 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-700">مندوب</span>}
                        {t && <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">{t.model}</span>}
                        {t && <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${t.urgent ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{t.urgent ? "عاجل" : "عادي"}</span>}
                        <select aria-label={`نقل ${c.ref}`} value={c.stage} onChange={(e) => void move(c.id, e.target.value)} className="ms-auto rounded-md bg-transparent px-1 text-[11px] text-muted">
                          {stagesOf.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                        </select>
                      </div>
                      <div className="mt-2 text-sm font-semibold leading-snug">{q ? q.lab : t!.lab}</div>
                      <div className="text-[11px] text-muted">{q ? `${q.ref} · ${q.kits} قطعة · ${money(q.total)}` : `${t!.ref} · ${t!.problem}`}</div>
                      <div className="mt-2.5 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-[var(--ui-a,#14733f)]" style={{ width: `${c.progress}%` }} /></div>
                      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-muted">
                        <Clock className="size-3.5" />
                        <span>{q ? (q.stage === "done" ? `منذ ${q.date}` : `تنتهي ${when(q.days)}`) : `فُتح ${when(-t!.age)}`}</span>
                        {q?.stage === "done" ? null : q ? <Link href={`/station?quote=${q.id}`} className="ms-auto text-brand-dark hover:underline">فتح</Link> : null}
                        <span className={q?.stage === "done" || !q ? "ms-auto" : ""}><Avatar name={(q ? q.rep : t!.tech) || (q ? q.lab : t!.lab)} className="size-6 text-[9px]" /></span>
                      </div>
                    </article>
                  );
                })}
                {mine.length === 0 && <p className="rounded-2xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">اسحب بطاقة إلى هنا</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
