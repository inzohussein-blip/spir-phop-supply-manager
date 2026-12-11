"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Wrench, Plus, Search, AlertTriangle, CheckCircle2, CalendarClock, ShieldCheck, Printer, Trash2, BookOpen, RotateCcw, X } from "lucide-react";
import { TableDoc } from "@/components/docs/TableDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { getLabs, getSales, getSettings, getDevices, saleRef } from "@/lib/supply/store";
import { getDevices as getGuideDevices } from "@/lib/guide/store";
import { getPrefs, printExtras } from "@/lib/supply/prefs";
import {
  getUnits, getVisits, getTickets, saveUnit, deleteUnit, addVisit, deleteVisit, openTicket, closeTicket, reopenTicket, deleteTicket,
  nextService, lastService, warrantyState, serviceAlerts, VISIT_LABEL, type Unit, type VisitKind,
} from "@/lib/supply/service";
import { fillTemplate } from "@/lib/settings-shared";
import { waLink } from "@/lib/whatsapp";
import { addMonthsYmd, todayYmd, daysUntil } from "@/lib/local/util";

const inp = "rounded-lg border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-brand";
const W_LABEL = { none: "", active: "بالضمان", ending: "الضمان ينتهي قريباً", ended: "انتهى الضمان" } as const;
const W_TONE = { none: "", active: "bg-emerald-50 text-emerald-700", ending: "bg-amber-50 text-amber-700", ended: "bg-canvas text-muted" } as const;

/** «أجهزة المختبرات والصيانة»: devices at the labs, their warranty and maintenance, and fault reports. */
export default function StationServicePage() {
  const prefs = getPrefs();
  const [tick, setTick] = useState(0);
  const reload = () => setTick((n) => n + 1);
  const [tab, setTab] = useState<"units" | "due" | "tickets">("units");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string>("");
  const [form, setForm] = useState<Partial<Unit> | null>(null);
  const [msg, setMsg] = useState("");
  const [print, setPrint] = useState(false);

  // ?lab=<id> (from the labs record) or ?unit=<id>.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (sp.get("unit")) setSel(sp.get("unit")!);
    if (sp.get("lab")) setQ(getLabs().find((l) => l.id === sp.get("lab"))?.name ?? "");
    if (sp.get("tab") === "tickets") setTab("tickets");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const data = useMemo(() => {
    const visits = getVisits();
    const units = getUnits().map((u) => ({ u, next: nextService(u, visits), w: warrantyState(u, 30), open: getTickets().filter((t) => t.unit_id === u.id && t.status === "open").length }));
    return { units, alerts: serviceAlerts(prefs.serviceWarnDays), tickets: [...getTickets()].sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || b.created_at - a.created_at), visits };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const models = useMemo(() => [...new Set([...getDevices().map((d) => d.name), ...getGuideDevices().map((g) => g.name)])].sort(), []);
  const labs = useMemo(() => getLabs(), [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!prefs.service) return <p className="text-sm text-muted">أجهزة المختبرات والصيانة مطفأة من الإعدادات.</p>;
  const term = q.trim().toLowerCase();
  const shown = data.units.filter(({ u }) => !term || [u.lab_name, u.model, u.serial].some((x) => x.toLowerCase().includes(term)));
  const unit = data.units.find((x) => x.u.id === sel);

  function blank(): Partial<Unit> {
    const today = todayYmd();
    return { lab_name: "", model: "", serial: "", installed_on: today, warranty_until: prefs.warrantyMonths ? addMonthsYmd(today, prefs.warrantyMonths) : "", service_months: prefs.serviceMonths, active: true };
  }
  async function save() {
    if (!form) return;
    const guide = getGuideDevices().find((g) => g.name === form.model);
    const dev = getDevices().find((d) => d.name === form.model);
    const r = await saveUnit({ ...(form as Unit), guide_id: guide?.id ?? form.guide_id, device_id: dev?.id ?? form.device_id });
    if (!r.ok) { setMsg(r.error ?? "تعذّر الحفظ"); return; }
   
    setMsg(form.id ? "حُفظ الجهاز." : "سُجّل الجهاز."); setForm(null); setSel(r.id!); reload();
  }

  return (
    <div>
      <div className="no-print mb-5 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Wrench className="size-6" /> أجهزة المختبرات والصيانة</h1>
          <p className="mt-1 text-sm text-muted">كل جهاز باعته الشركة أو نصّبته في مختبر: رقمه التسلسلي وضمانه، ومواعيد صيانته مع التذكير، وبلاغات الأعطال وسجل الزيارات.</p>
        </div>
        <button onClick={() => { setForm(blank()); setMsg(""); }} data-testid="unit-new" className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark"><Plus className="size-4" /> تسجيل جهاز</button>
      </div>

      <div className="no-print mb-4 grid gap-3 sm:grid-cols-4">
        {[["الأجهزة", data.units.filter((x) => x.u.active).length, "", ShieldCheck], ["صيانة مستحقة", data.alerts.due.length, data.alerts.due.length ? "text-amber-700" : "", CalendarClock],
          ["صيانة متأخرة", data.alerts.late.length, data.alerts.late.length ? "text-red-600" : "", AlertTriangle], ["بلاغات مفتوحة", data.alerts.open.length, data.alerts.open.length ? "text-red-600" : "", Wrench]].map(([l, v, tone, Icon]) => {
          const I = Icon as typeof Wrench;
          return <div key={l as string} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-card)]"><I className="size-5 text-brand" /><div><div className="text-xs text-muted">{l as string}</div><div className={`text-xl font-bold tabular-nums ${tone}`}>{v as number}</div></div></div>;
        })}
      </div>

      {form && (
        <div className="no-print mb-4 rounded-2xl border border-brand/40 bg-surface p-4 shadow-[var(--shadow-card)]" data-testid="unit-form">
          <div className="mb-3 flex items-center text-sm font-bold">{form.id ? "تعديل جهاز" : "تسجيل جهاز في مختبر"}<button onClick={() => setForm(null)} aria-label="إغلاق" className="ms-auto text-muted"><X className="size-4" /></button></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs text-muted">المختبر *
              <select value={form.lab_id ?? ""} onChange={(e) => setForm({ ...form, lab_id: e.target.value, lab_name: labs.find((l) => l.id === e.target.value)?.name ?? "" })} aria-label="مختبر الجهاز" className={inp}>
                <option value="">اختر…</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">الجهاز *
              <input list="unit-models" value={form.model ?? ""} onChange={(e) => setForm({ ...form, model: e.target.value })} aria-label="اسم الجهاز" className={inp} />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">الرقم التسلسلي<input value={form.serial ?? ""} onChange={(e) => setForm({ ...form, serial: e.target.value })} aria-label="الرقم التسلسلي" dir="ltr" className={inp} /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">عن الفاتورة
              <select value={form.sale_id ?? ""} onChange={(e) => setForm({ ...form, sale_id: e.target.value || undefined })} className={inp}>
                <option value="">—</option>
                {getSales().filter((s) => !form.lab_id || s.lab_id === form.lab_id).slice(-40).reverse().map((s) => <option key={s.id} value={s.id}>{saleRef(s)} · {s.sale_date}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">تاريخ التنصيب<input type="date" value={form.installed_on ?? ""} onChange={(e) => setForm({ ...form, installed_on: e.target.value, warranty_until: !form.id && prefs.warrantyMonths && e.target.value ? addMonthsYmd(e.target.value, prefs.warrantyMonths) : form.warranty_until })} className={inp} /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">الضمان حتى<input type="date" value={form.warranty_until ?? ""} onChange={(e) => setForm({ ...form, warranty_until: e.target.value })} aria-label="الضمان حتى" className={inp} /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">صيانة كل (شهر، 0 بلا جدول)<input type="number" min={0} max={60} value={form.service_months ?? 0} onChange={(e) => setForm({ ...form, service_months: Number(e.target.value) })} aria-label="صيانة كل" className={inp} /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">ملاحظات<input value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inp} /></label>
          </div>
          <datalist id="unit-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          <div className="mt-3 flex items-center gap-2">
            <button onClick={save} data-testid="unit-save" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">حفظ</button>
            {form.id && <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={form.active !== false} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> في الخدمة</label>}
          </div>
        </div>
      )}
      {msg && <p className="no-print mb-3 text-sm text-brand-dark" role="status">{msg}</p>}

      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        {([["units", "الأجهزة"], ["due", `الصيانة المستحقة (${data.alerts.due.length})`], ["tickets", `بلاغات الأعطال (${data.alerts.open.length})`]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} data-testid={`service-tab-${k}`} className={`rounded-lg border px-3 py-1.5 text-sm ${tab === k ? "border-brand bg-brand text-white" : "border-line bg-surface hover:bg-canvas"}`}>{l}</button>
        ))}
        {tab === "units" && (
          <div className="ms-auto flex min-w-56 items-center gap-2 rounded-lg border border-line bg-surface px-3">
            <Search className="size-4 text-muted" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="المختبر أو الجهاز أو الرقم التسلسلي…" className="w-full bg-transparent py-2 text-sm outline-none" />
          </div>
        )}
      </div>

      {tab === "units" && (
        <div className="no-print overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[760px] text-sm" data-testid="units-list">
            <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">المختبر</th><th className="px-4 py-3 font-medium">الجهاز</th><th className="px-4 py-3 font-medium">التسلسلي</th><th className="px-4 py-3 font-medium">الضمان</th><th className="px-4 py-3 font-medium">الصيانة القادمة</th><th className="px-4 py-3" /></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">لا أجهزة مسجّلة{term ? " بهذا البحث" : " — «تسجيل جهاز» لإضافة أول جهاز"}</td></tr>}
              {shown.map(({ u, next, w, open }) => (
                <tr key={u.id} data-unit={u.model} className={`border-b border-line last:border-0 hover:bg-canvas ${!u.active ? "opacity-50" : ""} ${sel === u.id ? "bg-brand-light/30" : ""}`}>
                  <td className="px-4 py-3 font-medium">{u.lab_name}</td>
                  <td className="px-4 py-3">{u.model}{open > 0 && <span className="ms-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{open} عطل</span>}</td>
                  <td className="px-4 py-3 font-mono text-xs" dir="ltr">{u.serial || "—"}</td>
                  <td className="px-4 py-3">{w !== "none" ? <span className={`rounded-full px-2 py-0.5 text-[11px] ${W_TONE[w]}`}>{W_LABEL[w]} · {u.warranty_until}</span> : <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3 tabular-nums">{next ? <span className={daysUntil(next) < 0 ? "font-semibold text-red-600" : daysUntil(next) <= prefs.serviceWarnDays ? "font-semibold text-amber-700" : ""} data-testid="unit-next">{next}</span> : <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3"><button onClick={() => { setSel(u.id); setPrint(false); }} className="rounded-lg border border-line px-3 py-1 text-xs hover:bg-surface">السجل</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "due" && (
        <ul className="no-print flex flex-col gap-2" data-testid="service-due">
          {data.alerts.due.length === 0 && <li className="rounded-2xl border border-line bg-surface p-6 text-center text-sm text-muted">لا صيانة مستحقة خلال {prefs.serviceWarnDays} يوماً.</li>}
          {data.alerts.due.map(({ unit: u, next, days }) => (
            <li key={u.id} className={`flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-sm ${days < 0 ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/50"}`}>
              <b>{u.lab_name}</b><span>{u.model}</span><span className="font-mono text-xs" dir="ltr">{u.serial}</span>
              <span className="ms-auto text-xs">{next} · {days < 0 ? `متأخرة ${-days} يوم` : days === 0 ? "اليوم" : `بعد ${days} يوم`}</span>
              <button onClick={async () => { await addVisit({ unit_id: u.id, kind: "maintenance" }); setMsg(`سُجّلت صيانة ${u.model} اليوم.`); reload(); }} data-testid="service-done" className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white">تمّت الصيانة اليوم</button>
              <WaRemind unit={u} next={next} />
            </li>
          ))}
          {data.alerts.warranty.length > 0 && <li className="mt-2 text-xs text-muted">ضمان ينتهي قريباً: {data.alerts.warranty.map((u) => `${u.model} (${u.lab_name}) ${u.warranty_until}`).join("، ")}</li>}
        </ul>
      )}

      {tab === "tickets" && (
        <div className="no-print overflow-x-auto rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
          <table className="w-full min-w-[760px] text-sm" data-testid="tickets-list">
            <thead className="border-b border-line text-right text-muted"><tr><th className="px-4 py-3 font-medium">الرقم</th><th className="px-4 py-3 font-medium">التاريخ</th><th className="px-4 py-3 font-medium">المختبر والجهاز</th><th className="px-4 py-3 font-medium">العطل</th><th className="px-4 py-3 font-medium">الحالة</th><th className="px-4 py-3" /></tr></thead>
            <tbody>
              {data.tickets.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-muted">لا بلاغات — يُفتح البلاغ من سجل الجهاز.</td></tr>}
              {data.tickets.map((t) => {
                const u = data.units.find((x) => x.u.id === t.unit_id)?.u;
                return (
                  <tr key={t.id} data-ticket={t.ticket_ref} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{t.ticket_ref}</td>
                    <td className="px-4 py-3 tabular-nums text-muted">{t.opened}</td>
                    <td className="px-4 py-3"><b>{t.lab_name}</b> · {u?.model}</td>
                    <td className="px-4 py-3">{t.urgent && <span className="me-1 rounded bg-red-600 px-1 text-[10px] text-white">عاجل</span>}{t.problem}{t.fix && <div className="text-xs text-emerald-700">الإصلاح: {t.fix}</div>}</td>
                    <td className="px-4 py-3">{t.status === "open" ? <span className="text-xs font-semibold text-red-600">مفتوح</span> : <span className="text-xs text-emerald-700">أُغلق {t.closed}</span>}</td>
                    <td className="px-4 py-3"><button onClick={() => { setSel(t.unit_id); setTab("units"); }} className="rounded-lg border border-line px-2 py-0.5 text-xs">الجهاز</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {unit && <UnitRecord key={unit.u.id + tick} u={unit.u} onEdit={() => setForm(unit.u)} onChanged={(m) => { if (m) setMsg(m); reload(); }} onClose={() => setSel("")} print={print} setPrint={setPrint} onDeleted={() => { setSel(""); reload(); }} />}
    </div>
  );
}

function WaRemind({ unit: u, next }: { unit: Unit; next: string }) {
  const phone = getLabs().find((l) => l.id === u.lab_id)?.phone;
  if (!phone) return null;
  const s = getSettings();
  const text = `مرحباً ${u.lab_name}، نذكّركم بموعد الصيانة الدورية لجهاز ${u.model}${u.serial ? ` (${u.serial})` : ""} بتاريخ ${next}. ${s.companyName}`;
  return <a href={waLink(phone, text, s.countryCode)} target="_blank" rel="noreferrer" className="rounded-lg bg-green-600 px-3 py-1 text-xs font-semibold text-white">تذكير واتساب</a>;
}

function UnitRecord({ u, onEdit, onChanged, onClose, onDeleted, print, setPrint }: { u: Unit; onEdit: () => void; onChanged: (m?: string) => void; onClose: () => void; onDeleted: () => void; print: boolean; setPrint: (v: boolean) => void }) {
  const visits = getVisits().filter((v) => v.unit_id === u.id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at - a.created_at);
  const tickets = getTickets().filter((t) => t.unit_id === u.id).sort((a, b) => b.created_at - a.created_at);
  const [kind, setKind] = useState<VisitKind>("maintenance");
  const [vDate, setVDate] = useState(todayYmd());
  const [tech, setTech] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [fix, setFix] = useState<Record<string, string>>({});
  const next = nextService(u);
  const s = getSettings();
  const sale = u.sale_id ? getSales().find((x) => x.id === u.sale_id) : undefined;

  return (
    <div className="mt-5" data-testid="unit-record">
      <div className="no-print rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Wrench className="size-4 text-brand" /><b>{u.model}</b><span className="text-sm text-muted">— {u.lab_name}</span>
          {u.serial && <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-xs" dir="ltr">{u.serial}</span>}
          <div className="ms-auto flex flex-wrap gap-1">
            {u.guide_id && <Link href={`/guide/device/${u.guide_id}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs hover:bg-canvas"><BookOpen className="size-3.5" /> دليل الجهاز</Link>}
            <button onClick={() => setPrint(!print)} data-testid="unit-print" className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs hover:bg-canvas"><Printer className="size-3.5" /> بطاقة الجهاز</button>
            <button onClick={onEdit} className="rounded-lg border border-line px-2 py-1 text-xs hover:bg-canvas">تعديل</button>
            <button onClick={async () => { if (!window.confirm("حذف الجهاز وسجلّه كاملاً؟")) return; await deleteUnit(u.id); onDeleted(); }} aria-label="حذف الجهاز" className="grid size-7 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50"><Trash2 className="size-4" /></button>
            <button onClick={onClose} aria-label="إغلاق السجل" className="grid size-7 place-items-center rounded-lg border border-line"><X className="size-4" /></button>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-canvas px-2.5 py-1">نُصّب {u.installed_on}</span>
          {u.warranty_until && <span className={`rounded-full px-2.5 py-1 ${W_TONE[warrantyState(u)]}`}>الضمان حتى {u.warranty_until}</span>}
          <span className="rounded-full bg-canvas px-2.5 py-1">آخر صيانة {lastService(u)}</span>
          {next && <span className="rounded-full bg-brand-light px-2.5 py-1 text-brand-dark">القادمة {next} (كل {u.service_months} شهر)</span>}
          {sale && <Link href={`/station/invoice/${sale.id}`} className="rounded-full bg-canvas px-2.5 py-1 underline">الفاتورة {saleRef(sale)}</Link>}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-semibold text-muted">تسجيل زيارة</div>
            <div className="flex flex-wrap gap-2">
              <select value={kind} onChange={(e) => setKind(e.target.value as VisitKind)} aria-label="نوع الزيارة" className={inp}>{(Object.keys(VISIT_LABEL) as VisitKind[]).filter((k) => k !== "install").map((k) => <option key={k} value={k}>{VISIT_LABEL[k]}</option>)}</select>
              <input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} aria-label="تاريخ الزيارة" className={inp} />
              <input value={tech} onChange={(e) => setTech(e.target.value)} placeholder="المهندس" className={`${inp} w-32`} />
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ما أُنجز" aria-label="ملاحظة الزيارة" className={`${inp} min-w-40 flex-1`} />
              <button onClick={async () => { const r = await addVisit({ unit_id: u.id, kind, date: vDate, tech, note }); if (r.ok) { setNote(""); onChanged("سُجّلت الزيارة."); } }} data-testid="visit-add" className="rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white">إضافة</button>
            </div>
            <ul className="mt-3 flex max-h-64 flex-col gap-1 overflow-y-auto text-sm" data-testid="visit-list">
              {visits.map((v) => (
                <li key={v.id} className="flex items-center gap-2 rounded-lg bg-canvas px-2 py-1">
                  <span className="tabular-nums text-xs text-muted">{v.date}</span><b className="text-xs">{VISIT_LABEL[v.kind]}</b><span className="flex-1 truncate">{v.note}{v.tech ? ` · ${v.tech}` : ""}</span>
                  {v.kind !== "install" && !v.ticket_id && <button onClick={async () => { await deleteVisit(v.id); onChanged(); }} aria-label="حذف الزيارة" className="text-muted hover:text-red-600"><X className="size-3.5" /></button>}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-2 text-xs font-semibold text-muted">بلاغ عطل</div>
            <div className="flex flex-wrap gap-2">
              <input value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="وصف العطل كما أبلغ عنه المختبر" aria-label="وصف العطل" className={`${inp} min-w-48 flex-1`} />
              <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> عاجل</label>
              <button onClick={async () => { const r = await openTicket({ unit_id: u.id, problem, urgent }); if (r.ok) { setProblem(""); onChanged("فُتح البلاغ."); } }} data-testid="ticket-open" className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white">فتح بلاغ</button>
            </div>
            <ul className="mt-3 flex flex-col gap-1.5 text-sm">
              {tickets.map((t) => (
                <li key={t.id} className={`rounded-lg px-2 py-1.5 ${t.status === "open" ? "bg-red-50/70" : "bg-canvas"}`}>
                  <div className="flex items-center gap-2"><span className="font-mono text-xs" dir="ltr">{t.ticket_ref}</span><span className="text-xs text-muted">{t.opened}</span><span className="flex-1">{t.problem}</span>
                    {t.status === "done" ? <><span className="text-xs text-emerald-700"><CheckCircle2 className="inline size-3.5" /> {t.closed}</span><button onClick={async () => { await reopenTicket(t.id); onChanged(); }} aria-label="إعادة فتح" className="text-muted"><RotateCcw className="size-3.5" /></button></> : null}
                    <button onClick={async () => { if (window.confirm("حذف البلاغ؟")) { await deleteTicket(t.id); onChanged(); } }} aria-label="حذف البلاغ" className="text-muted hover:text-red-600"><X className="size-3.5" /></button>
                  </div>
                  {t.status === "open" && (
                    <div className="mt-1 flex gap-2">
                      <input value={fix[t.id] ?? ""} onChange={(e) => setFix({ ...fix, [t.id]: e.target.value })} placeholder="ما الذي أُصلح؟" aria-label={`إصلاح ${t.ticket_ref}`} className={`${inp} flex-1 py-1 text-xs`} />
                      <button onClick={async () => { const r = await closeTicket(t.id, { fix: fix[t.id] ?? "", tech }); if (r.ok) { onChanged("أُغلق البلاغ وسُجّل الإصلاح."); } }} data-testid="ticket-close" className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white">إغلاق</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      {print && (
        <div className="mt-4">
          <div className="no-print mb-3 flex justify-end">
            <DocActions fileName={`device-${u.serial || u.id.slice(0, 6)}`} phone={getLabs().find((l) => l.id === u.lab_id)?.phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: `بطاقة جهاز ${u.model}`, company: s.companyName, lab: u.lab_name })} />
          </div>
          <DocFrame>
            <TableDoc
              s={s}
              x={printExtras(getPrefs(), s)}
              title="بطاقة جهاز وسجل صيانة"
              meta={[["المختبر", u.lab_name], ["الجهاز", u.model], ["الرقم التسلسلي", u.serial || "—"], ["التنصيب", u.installed_on], ["الضمان حتى", u.warranty_until || "—"], ["الصيانة القادمة", next || "—"]]}
              cols={[{ key: "date", label: "التاريخ", width: 90 }, { key: "kind", label: "النوع", width: 90 }, { key: "note", label: "التفاصيل" }, { key: "tech", label: "المهندس", width: 110 }]}
              rows={[...visits].reverse().map((v) => ({ date: v.date, kind: VISIT_LABEL[v.kind], note: v.note ?? "", tech: v.tech ?? "" }))}
              notes={u.notes}
              signLeft={<div style={{ color: "#6b7280" }}>توقيع المختبر<div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} /></div>}
            />
          </DocFrame>
        </div>
      )}
    </div>
  );
}
