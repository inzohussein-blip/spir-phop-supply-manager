"use client";

import { useEffect, useState } from "react";
import { Building2, MessageCircle, Wallet, Wrench } from "lucide-react";
import { money, CURRENCY } from "@/lib/utils";
import { useMandoob } from "@/components/mandoob/MandoobShell";
import { api, ERR, EVENT_STATUS, field, type RepEvent } from "@/components/mandoob/shared";

const METHOD = { cash: "نقداً", transfer: "تحويل", cheque: "صك" } as const;
/** An Iraqi number as WhatsApp wants it (07… → 9647…). */
const waPhone = (p: string) => { const d = p.replace(/\D/g, ""); return d.startsWith("00") ? d.slice(2) : d.startsWith("0") ? `964${d.slice(1)}` : d; };

/** «مختبراتي»: one lab's statement (sent on WhatsApp), money taken from it, and a fault reported. */
export default function MandoobLabs() {
  const { me, code, reload, setMe } = useMandoob();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fresh accounts once, when the page opens
  useEffect(() => { void reload(); }, []);
  const [lab, setLab] = useState("");
  const [tab, setTab] = useState<"account" | "pay" | "ticket">("account");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<keyof typeof METHOD>("cash");
  const [unit, setUnit] = useState("");
  const [problem, setProblem] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const L = me.labs.find((l) => l.id === lab);
  const info = lab ? me.info?.[lab] ?? null : null;
  const mine = (me.events ?? []).filter((e) => e.lab_id === lab && e.kind !== "visit");

  const statement = () => {
    if (!L || !info) return "";
    const rows = info.invoices.map((i) => `• ${i.ref} (${i.date}): ${money(i.remaining)} من ${money(i.total)}${i.overdue ? " — متأخرة" : ""}`);
    return [`كشف حساب ${L.name} — ${me.company}`, ...rows, `الرصيد المستحق: ${money(info.balance)} ${CURRENCY}`, ...(info.overdue > 0 ? [`منه متأخر: ${money(info.overdue)} ${CURRENCY}`] : []), `المندوب: ${me.rep.name}`].join("\n");
  };

  async function send(op: "payment" | "ticket") {
    setErr(""); setMsg("");
    if (!lab) return setErr("bad_lab");
    setBusy(true);
    const r = await api(code, op, op === "payment" ? { labId: lab, amount: Math.round(Number(amount.replace(/,/g, "")) || 0), method, notes } : { labId: lab, unitId: unit, problem, urgent });
    setBusy(false);
    if (!r.ok) return setErr(String(r.error ?? "unreachable"));
    setMe((m) => ({ ...m, events: (r.events as RepEvent[]) ?? m.events }));
    const later = r.queued ? " (حُفظ على الهاتف — يُرسل تلقائياً عند عودة الاتصال)" : "";
    if (op === "payment") { setAmount(""); setNotes(""); setMsg(`أُرسلت الدفعة — تصبح سند قبض حين تؤكّدها الشركة.${later}`); }
    else { setProblem(""); setUrgent(false); setUnit(""); setMsg(`أُرسل البلاغ إلى الشركة.${later}`); }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><Building2 className="size-6 text-brand" /> مختبراتي</h1>
      <select value={lab} onChange={(e) => { setLab(e.target.value); setMsg(""); setErr(""); setUnit(""); }} aria-label="المختبر" className={field} data-testid="labs-pick">
        <option value="">اختر المختبر…</option>
        {me.labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      {msg && <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-brand-dark" role="status" data-testid="labs-msg">{msg}</p>}
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert" data-testid="labs-error">{ERR[err] ?? "تعذّر الطلب."}</p>}
      {L && (
        <>
          <div className="flex gap-1 rounded-2xl border border-line bg-surface p-1 text-sm" role="tablist">
            {([["account", "كشف الحساب", Building2], ["pay", "تسجيل دفعة", Wallet], ["ticket", "بلاغ عطل", Wrench]] as const).map(([k, l, Icon]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`labs-tab-${k}`}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl py-2 ${tab === k ? "bg-brand font-semibold text-white" : "text-muted"}`}><Icon className="size-4" /> {l}</button>
            ))}
          </div>

          {tab === "account" && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]" data-testid="lab-statement">
              {!info ? <p className="text-sm text-muted">لم تنشر الشركة حساب هذا المختبر بعد.</p> : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-xl bg-brand-light/40 p-2"><div className="text-[11px] text-muted">الرصيد المستحق</div><div className="font-bold tabular-nums" data-testid="lab-balance">{money(info.balance)}</div></div>
                    <div className="rounded-xl bg-red-50 p-2"><div className="text-[11px] text-muted">متأخر</div><div className="font-bold tabular-nums text-red-700">{money(info.overdue)}</div></div>
                  </div>
                  <ul className="mt-3 flex flex-col gap-1 text-xs">
                    {info.invoices.length === 0 && <li className="text-muted">لا فواتير مفتوحة.</li>}
                    {info.invoices.map((i) => (
                      <li key={i.ref} className="flex items-center gap-2 border-b border-line/60 pb-1">
                        <span className="font-mono" dir="ltr">{i.ref}</span><span className="text-muted">{i.date}</span>
                        <span className="flex-1 text-end tabular-nums">{money(i.remaining)} / {money(i.total)}</span>
                        {i.overdue && <span className="rounded-full bg-red-50 px-1.5 text-[10px] text-red-700">متأخرة</span>}
                      </li>
                    ))}
                  </ul>
                  {info.last_sale && <div className="mt-2 text-[11px] text-muted">آخر شراء: {info.last_sale}</div>}
                  <a href={`https://wa.me/${L.phone ? waPhone(L.phone) : ""}?text=${encodeURIComponent(statement())}`} target="_blank" rel="noreferrer" data-testid="lab-whatsapp"
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-2.5 font-semibold text-white"><MessageCircle className="size-4" /> إرسال الكشف واتساب</a>
                </>
              )}
            </div>
          )}

          {tab === "pay" && (
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]" data-testid="lab-pay">
              <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" dir="ltr" placeholder="المبلغ المستلم" aria-label="المبلغ المستلم" className={field} />
              <select value={method} onChange={(e) => setMethod(e.target.value as keyof typeof METHOD)} aria-label="طريقة الدفع" className={field}>
                {Object.entries(METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظة (رقم الصك…)" aria-label="ملاحظة الدفعة" className={field} />
              <button type="button" disabled={busy} onClick={() => void send("payment")} className="rounded-2xl bg-brand py-3 font-semibold text-white disabled:opacity-60" data-testid="pay-send">إرسال الدفعة للشركة</button>
              <p className="text-[11px] text-muted">تُسجَّل سند قبض باسمك حين تؤكّدها الشركة في «محطة المندوب».</p>
            </div>
          )}

          {tab === "ticket" && (
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]" data-testid="lab-ticket">
              {(info?.units.length ?? 0) === 0 ? <p className="text-sm text-muted">لا أجهزة مسجّلة لهذا المختبر.</p> : (
                <>
                  <select value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="الجهاز" className={field}>
                    <option value="">اختر الجهاز…</option>
                    {info!.units.map((u) => <option key={u.id} value={u.id}>{u.model}{u.serial ? ` · ${u.serial}` : ""}</option>)}
                  </select>
                  <textarea value={problem} onChange={(e) => setProblem(e.target.value)} rows={3} placeholder="وصف العطل" aria-label="وصف العطل" className={`${field} text-sm`} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="size-4" aria-label="عاجل" /> عاجل</label>
                  <button type="button" disabled={busy} onClick={() => void send("ticket")} className="rounded-2xl bg-brand py-3 font-semibold text-white disabled:opacity-60" data-testid="ticket-send">إرسال البلاغ</button>
                </>
              )}
            </div>
          )}

          <section>
            <h2 className="mb-2 font-bold">ما أرسلته لهذا المختبر</h2>
            <ul className="flex flex-col gap-1.5" data-testid="lab-events">
              {mine.length === 0 && <li className="text-sm text-muted">لا شيء بعد.</li>}
              {mine.map((e) => (
                <li key={e.id} data-kind={e.kind} data-status={e.status} className="rounded-xl border border-line bg-surface px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <b className="flex-1">{e.kind === "payment" ? `دفعة ${money(Number(e.data.amount) || 0)} · ${METHOD[e.data.method ?? "cash"]}` : `عطل ${e.data.model ?? ""}${e.data.urgent ? " · عاجل" : ""}`}</b>
                    <span className={`rounded-full px-2 py-0.5 ${EVENT_STATUS[e.status][1]}`}>{EVENT_STATUS[e.status][0]}</span>
                  </div>
                  {e.kind === "ticket" && e.data.problem && <div className="mt-0.5 text-muted">{e.data.problem}</div>}
                  {e.ref && <div className="mt-0.5 text-muted">المرجع: <span dir="ltr">{e.ref}</span></div>}
                  {e.reason && <div className="mt-0.5 text-red-700" data-testid="event-reason">السبب: {e.reason}</div>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
