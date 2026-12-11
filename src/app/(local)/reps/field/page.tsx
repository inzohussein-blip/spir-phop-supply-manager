"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, CalendarCheck, Wallet, Wrench, RefreshCw, Check, X, Upload } from "lucide-react";
import { cachedEvents, confirmPayment, confirmTicket, getReps, labInfo, markSeen, publish, pullEvents, rejectEvent, setPlanDays, type Rep, type RepEvent } from "@/lib/reps/store";
import { getLabs } from "@/lib/supply/store";
import { money } from "@/lib/utils";

const DAYS = ["سبت", "أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة"];
const METHOD = { cash: "نقداً", transfer: "حوالة", cheque: "صك" } as const;
const STATE: Record<RepEvent["status"], [string, string]> = {
  new: ["جديد", "bg-sky-50 text-sky-700"], seen: ["اطُّلع عليه", "bg-canvas text-muted"],
  confirmed: ["مؤكَّد", "bg-teal-50 text-brand-dark"], rejected: ["مرفوض", "bg-gray-100 text-gray-600"],
};
const card = "rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]";
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * «الميدان»: the reps' work outside — each one's weekly visit plan and the visits they logged from
 * their phones (with the labs that need a visit), the money they took from labs (confirmed here it
 * becomes a receipt at the sales station), and the device faults they reported (confirmed, a ticket
 * at «الأجهزة والصيانة»). What the phone sends comes through the company's own database.
 */
export default function RepsField() {
  const [tab, setTab] = useState<"visits" | "payments" | "tickets">("visits");
  const [reps, setReps] = useState<Rep[]>([]);
  const [events, setEvents] = useState<RepEvent[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [pick, setRepId] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true);
    const r = await pullEvents();
    setBusy(false);
    setEvents(r.events);
    if (!r.ok) setMsg(r.error === "no_code" ? "يعمل للشركة المفعّلة برمزها والمربوطة بقاعدة بياناتها الخاصة." : "تعذّر الاتصال بقاعدة بيانات الشركة — يُعرض آخر ما وصل.");
  }, []);
  useEffect(() => {
    // This device's data (and the company's database) once the page is on screen.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReps(getReps()); setEvents(cachedEvents()); void refresh();
  }, [refresh]);
  const repId = pick || reps.find((r) => r.active)?.id || reps[0]?.id || "";

  const labs = useMemo(() => new Map(getLabs().map((l) => [l.id, l.name])), []);
  const rep = reps.find((r) => r.id === repId);
  const info = useMemo(() => (rep ? labInfo(new Set(rep.labs)) : {}), [rep]);
  const of = (kind: RepEvent["kind"]) => events.filter((e) => e.kind === kind);
  const waiting = (kind: RepEvent["kind"]) => of(kind).filter((e) => e.status === "new").length;

  async function act(fn: () => Promise<{ ok: boolean; error?: string; ref?: string } | boolean>, ok: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    const good = typeof r === "boolean" ? r : r.ok;
    setMsg(good ? ok + (typeof r === "object" && r.ref ? ` (${r.ref})` : "") : `تعذّر: ${typeof r === "object" ? r.error ?? "" : ""}`);
    await refresh();
  }
  function toggleDay(labId: string, d: number) {
    if (!rep) return;
    const cur = rep.plan?.[labId] ?? [];
    setPlanDays(rep.id, labId, cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]);
    setReps(getReps());
  }

  return (
    <div className="flex max-w-6xl flex-col gap-4" data-testid="reps-field">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex flex-1 items-center gap-2 text-2xl font-bold"><MapPin className="size-6 text-brand" /> الميدان</h1>
        <button type="button" disabled={busy} onClick={() => void refresh()} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-60" data-testid="field-refresh"><RefreshCw className="size-4" /> تحديث</button>
        <button type="button" disabled={busy} onClick={() => void act(publish, "نُشرت الخطط والحسابات للمندوبين")} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" data-testid="field-publish"><Upload className="size-4" /> نشر للمندوبين</button>
      </div>
      {msg && <p className="text-sm text-brand-dark" role="status" data-testid="field-msg">{msg}</p>}

      <div className="flex gap-1 border-b border-line text-sm" role="tablist">
        {([["visits", "الزيارات", CalendarCheck, waiting("visit")], ["payments", "التحصيل", Wallet, waiting("payment")], ["tickets", "بلاغات الأعطال", Wrench, waiting("ticket")]] as const).map(([k, l, Icon, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`field-tab-${k}`} onClick={() => setTab(k)}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-4 py-2 ${tab === k ? "border-brand font-semibold text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}>
            <Icon className="size-4" /> {l}{n > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{n}</span>}
          </button>
        ))}
      </div>

      {tab === "visits" && (
        <>
          <div className={card} data-testid="visit-plan">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex-1 font-bold">خطة الزيارات الأسبوعية</div>
              <select value={repId} onChange={(e) => setRepId(e.target.value)} aria-label="المندوب" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                {reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            {!rep || rep.labs.length === 0 ? <p className="text-sm text-muted">اختر للمندوب مختبراته من «المندوبون» أولاً.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted"><tr className="border-b border-line"><th className="p-2 text-start">المختبر</th>{DAYS.map((d) => <th key={d} className="p-2">{d}</th>)}<th className="p-2 text-start">يحتاج زيارة</th></tr></thead>
                  <tbody>
                    {rep.labs.map((id) => (
                      <tr key={id} className="border-b border-line/60" data-lab={labs.get(id)}>
                        <td className="p-2 font-medium">{labs.get(id) ?? "—"}</td>
                        {DAYS.map((d, i) => (
                          <td key={d} className="p-2 text-center">
                            <input type="checkbox" checked={(rep.plan?.[id] ?? []).includes(i)} onChange={() => toggleDay(id, i)} aria-label={`${labs.get(id)} يوم ${d}`} className="size-4" />
                          </td>
                        ))}
                        <td className="p-2 text-xs text-amber-700">{info[id]?.due.join(" · ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-muted">تُرسل الخطة إلى هاتف المندوب مع «نشر للمندوبين»: يرى زيارات اليوم والمختبرات التي تحتاج زيارة.</p>
              </div>
            )}
          </div>
          <div className={card}>
            <div className="mb-3 font-bold">الزيارات المسجّلة من الهواتف</div>
            <EventTable rows={of("visit")} testid="visits-log" cols={["المندوب", "المختبر", "الزيارة", "ملاحظة", "الموقع", "الوقت"]}
              cells={(e) => [e.rep_name, e.lab_name, e.data.done === false ? <span className="text-amber-700">لم تتم</span> : <span className="text-brand-dark">تمّت</span>, e.data.note || "—",
                e.data.loc ? <a href={`https://maps.google.com/?q=${e.data.loc.lat},${e.data.loc.lng}`} target="_blank" rel="noreferrer" className="text-brand-dark underline" dir="ltr">{e.data.loc.lat}, {e.data.loc.lng}</a> : "—", when(e.created_at)]}
              actions={(e) => e.status === "new" ? <button type="button" onClick={() => void act(() => markSeen(e), "عُلّمت كمطّلع عليها")} className="rounded-md border border-line px-2 py-1 text-xs">اطّلعت</button> : null} />
          </div>
        </>
      )}

      {tab === "payments" && (
        <div className={card}>
          <div className="mb-1 font-bold">دفعات استلمها المندوبون من المختبرات</div>
          <p className="mb-3 text-xs text-muted">«تأكيد» يسجّلها سند قبض في محطة البيع باسم المندوب (فيُطرح من دين المختبر وتُحسب في المحصَّل). «رفض» يرجعها للمندوب مع السبب.</p>
          <EventTable rows={of("payment")} testid="payments-log" cols={["المندوب", "المختبر", "المبلغ", "الطريقة", "ملاحظة", "الوقت"]}
            cells={(e) => [e.rep_name, e.lab_name, <b key="a" className="tabular-nums">{money(Number(e.data.amount) || 0)}</b>, METHOD[e.data.method ?? "cash"], e.data.note || "—", when(e.created_at)]}
            actions={(e) => e.status === "new" ? (
              <span className="flex gap-1">
                <button type="button" data-testid="payment-confirm" onClick={() => void act(() => confirmPayment(e), "سُجّل سند القبض")} className="inline-flex items-center gap-1 rounded-md bg-brand px-2 py-1 text-xs font-semibold text-white"><Check className="size-3.5" /> تأكيد</button>
                <button type="button" onClick={() => { const why = prompt("سبب الرفض (يراه المندوب):", ""); if (why !== null) void act(() => rejectEvent(e, why), "رُفضت الدفعة"); }} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs"><X className="size-3.5" /> رفض</button>
              </span>
            ) : null} />
        </div>
      )}

      {tab === "tickets" && (
        <div className={card}>
          <div className="mb-1 font-bold">أعطال أبلغ عنها المندوبون</div>
          <p className="mb-3 text-xs text-muted">«تأكيد» يفتح بلاغاً في «الأجهزة والصيانة» على الجهاز نفسه.</p>
          <EventTable rows={of("ticket")} testid="tickets-log" cols={["المندوب", "المختبر", "الجهاز", "العطل", "عاجل", "الوقت"]}
            cells={(e) => [e.rep_name, e.lab_name, e.data.model ?? "—", e.data.problem ?? "—", e.data.urgent ? <span className="font-semibold text-red-600">عاجل</span> : "—", when(e.created_at)]}
            actions={(e) => e.status === "new" ? (
              <span className="flex gap-1">
                <button type="button" data-testid="ticket-confirm" onClick={() => void act(() => confirmTicket(e), "فُتح البلاغ")} className="inline-flex items-center gap-1 rounded-md bg-brand px-2 py-1 text-xs font-semibold text-white"><Check className="size-3.5" /> فتح بلاغ</button>
                <button type="button" onClick={() => { const why = prompt("سبب الرفض (يراه المندوب):", ""); if (why !== null) void act(() => rejectEvent(e, why), "رُفض البلاغ"); }} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs"><X className="size-3.5" /> رفض</button>
              </span>
            ) : null} />
        </div>
      )}
    </div>
  );
}

function EventTable({ rows, cols, cells, actions, testid }: { rows: RepEvent[]; cols: string[]; cells: (e: RepEvent) => React.ReactNode[]; actions: (e: RepEvent) => React.ReactNode; testid: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={testid}>
        <thead className="text-xs text-muted"><tr className="border-b border-line">{cols.map((c) => <th key={c} className="p-2 text-start">{c}</th>)}<th className="p-2 text-start">الحالة</th><th className="p-2" /></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={cols.length + 2} className="p-4 text-center text-muted">لا شيء بعد.</td></tr>}
          {rows.map((e) => (
            <tr key={e.id} data-event={e.id} data-status={e.status} className="border-b border-line/60 align-top">
              {cells(e).map((c, i) => <td key={i} className="p-2">{c}</td>)}
              <td className="p-2"><span className={`rounded-full px-2 py-0.5 text-[11px] ${STATE[e.status][1]}`}>{STATE[e.status][0]}</span>{e.ref && <div className="mt-0.5 text-[11px] text-muted" dir="ltr">{e.ref}</div>}{e.reason && <div className="mt-0.5 text-[11px] text-muted">{e.reason}</div>}</td>
              <td className="p-2">{actions(e)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
