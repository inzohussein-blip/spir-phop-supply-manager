"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, MapPin, Check, X } from "lucide-react";
import { useMandoob } from "@/components/mandoob/MandoobShell";
import { api, DAYS, ERR, EVENT_STATUS, field, todayIdx, type RepEvent } from "@/components/mandoob/shared";

/** «زياراتي»: today's labs from the company's plan, the labs that need a visit, and the visit logged. */
export default function MandoobVisits() {
  const { me, code, reload, setMe } = useMandoob();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fresh plan once, when the page opens
  useEffect(() => { void reload(); }, []);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [withLoc, setWithLoc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const day = todayIdx();
  const plan = me.rep.plan ?? {};
  const today = me.labs.filter((l) => (plan[l.id] ?? []).includes(day));
  const due = me.labs.filter((l) => !today.includes(l) && (me.info?.[l.id]?.due.length ?? 0) > 0);
  const rest = me.labs.filter((l) => !today.includes(l) && !due.includes(l));
  const visits = (me.events ?? []).filter((e) => e.kind === "visit");
  const doneToday = (id: string) => visits.some((e) => e.lab_id === id && new Date(e.created_at).toDateString() === new Date().toDateString());

  const where = () => new Promise<{ lat: number; lng: number } | null>((res) => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { timeout: 8000, maximumAge: 60000 });
  });
  async function log(labId: string, done: boolean) {
    setErr(""); setMsg(""); setBusy(true);
    const loc = me.allowLocation && withLoc ? await where() : null;
    const r = await api(code, "visit", { labId, done, notes: note, ...(loc ? { loc } : {}) });
    setBusy(false);
    if (!r.ok) return setErr(String(r.error ?? "unreachable"));
    setMe((m) => ({ ...m, events: (r.events as RepEvent[]) ?? m.events }));
    setOpen(null); setNote("");
    setMsg((done ? "سُجّلت الزيارة" : "سُجّل أن الزيارة لم تتم") + (r.queued ? " — حُفظت على الهاتف وتُرسل عند عودة الاتصال" : ""));
  }

  const card = (l: { id: string; name: string }, tone: "today" | "due" | "rest") => {
    const info = me.info?.[l.id];
    const days = (plan[l.id] ?? []).map((d) => DAYS[d]).join("، ");
    return (
      <li key={l.id} data-lab={l.name} data-tone={tone} className={`rounded-2xl border bg-surface p-3 text-sm shadow-[var(--shadow-card)] ${tone === "today" ? "border-brand" : tone === "due" ? "border-amber-300" : "border-line"}`}>
        <div className="flex items-center gap-2">
          <b className="flex-1 truncate">{l.name}</b>
          {doneToday(l.id) && <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-brand-dark" data-testid="visit-done-today">زُرت اليوم</span>}
          <button type="button" onClick={() => { setOpen(open === l.id ? null : l.id); setNote(""); }} className="rounded-xl bg-brand px-3 py-1.5 text-xs font-semibold text-white" data-testid="visit-open">تسجيل زيارة</button>
        </div>
        {days && <div className="mt-1 text-[11px] text-muted">أيامه: {days}</div>}
        {info?.due.length ? <div className="mt-1 text-xs text-amber-800" data-testid="visit-why">{info.due.join(" · ")}</div> : null}
        {info && info.balance > 0 && <div className="mt-1 text-[11px] text-muted">عليه {info.balance.toLocaleString("en")}{info.overdue > 0 ? ` (متأخر ${info.overdue.toLocaleString("en")})` : ""}</div>}
        {open === l.id && (
          <div className="mt-2 flex flex-col gap-2 border-t border-line pt-2" data-testid="visit-form">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="ماذا جرى في الزيارة؟" aria-label="ملاحظة الزيارة" className={`${field} text-sm`} />
            {me.allowLocation && (
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={withLoc} onChange={(e) => setWithLoc(e.target.checked)} aria-label="إرسال موقعي" className="size-4" /><MapPin className="size-3.5" /> أرسل موقعي مع الزيارة (بموافقتك)</label>
            )}
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void log(l.id, true)} className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-brand py-2.5 font-semibold text-white disabled:opacity-60" data-testid="visit-save"><Check className="size-4" /> تمّت</button>
              <button type="button" disabled={busy} onClick={() => void log(l.id, false)} className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-line py-2.5 font-semibold disabled:opacity-60" data-testid="visit-missed"><X className="size-4" /> لم تتم</button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><CalendarCheck className="size-6 text-brand" /> زياراتي</h1>
      {msg && <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-brand-dark" role="status" data-testid="visit-msg">{msg}</p>}
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{ERR[err] ?? "تعذّر الطلب."}</p>}
      <section data-testid="visits-today">
        <h2 className="mb-2 font-bold">اليوم · {DAYS[day]}</h2>
        <ul className="flex flex-col gap-2">{today.length ? today.map((l) => card(l, "today")) : <li className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">لا زيارات في خطة اليوم.</li>}</ul>
      </section>
      {due.length > 0 && (
        <section data-testid="visits-due">
          <h2 className="mb-2 font-bold text-amber-800">مختبرات تحتاج زيارة</h2>
          <ul className="flex flex-col gap-2">{due.map((l) => card(l, "due"))}</ul>
        </section>
      )}
      {rest.length > 0 && (
        <section>
          <h2 className="mb-2 font-bold text-muted">بقية مختبراتي</h2>
          <ul className="flex flex-col gap-2">{rest.map((l) => card(l, "rest"))}</ul>
        </section>
      )}
      <section>
        <h2 className="mb-2 font-bold">آخر زياراتي</h2>
        <ul className="flex flex-col gap-1.5" data-testid="my-visits">
          {visits.length === 0 && <li className="text-sm text-muted">لا زيارات مسجّلة بعد.</li>}
          {visits.slice(0, 20).map((e) => (
            <li key={e.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs">
              <b className="flex-1 truncate">{e.lab_name}</b>
              <span className={e.data.done === false ? "text-amber-700" : "text-brand-dark"}>{e.data.done === false ? "لم تتم" : "تمّت"}</span>
              <span className="text-muted">{new Date(e.created_at).toLocaleString("ar-IQ-u-nu-latn")}</span>
              <span className={`rounded-full px-2 py-0.5 ${EVENT_STATUS[e.status][1]}`}>{EVENT_STATUS[e.status][0]}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
