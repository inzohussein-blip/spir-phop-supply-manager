"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, X } from "lucide-react";
import { field } from "@/components/ui/Modal";
import { saveUnit, deleteUnit, addVisit, deleteVisit, openTicket, closeTicket } from "@/app/actions/service";

const addMonths = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };

/** Register a device at a lab. */
export function UnitForm({ labs, models, sales, warrantyMonths, serviceMonths, today }: { labs: { id: string; name: string }[]; models: string[]; sales: { id: string; lab_id: string; label: string }[]; warrantyMonths: number; serviceMonths: number; today: string }) {
  const router = useRouter();
  const [v, setV] = useState({ lab_id: "", model: "", serial: "", installed_on: today, warranty_until: warrantyMonths ? addMonths(today, warrantyMonths) : "", service_months: String(serviceMonths), sale_id: "", notes: "" });
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="unit-form">
      <label className="text-xs text-muted">المختبر
        <select value={v.lab_id} onChange={set("lab_id")} aria-label="مختبر الجهاز" className={`mt-1 ${field}`}><option value="">اختر…</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      </label>
      <label className="text-xs text-muted">الجهاز<input list="unit-models" value={v.model} onChange={set("model")} aria-label="اسم الجهاز" className={`mt-1 ${field}`} /></label>
      <datalist id="unit-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
      <label className="text-xs text-muted">الرقم التسلسلي<input value={v.serial} onChange={set("serial")} aria-label="الرقم التسلسلي" dir="ltr" className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">عن الفاتورة
        <select value={v.sale_id} onChange={set("sale_id")} className={`mt-1 ${field}`}><option value="">—</option>{sales.filter((s) => !v.lab_id || s.lab_id === v.lab_id).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
      </label>
      <label className="text-xs text-muted">التنصيب<input type="date" value={v.installed_on} onChange={(e) => setV({ ...v, installed_on: e.target.value, warranty_until: warrantyMonths && e.target.value ? addMonths(e.target.value, warrantyMonths) : v.warranty_until })} className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">الضمان حتى<input type="date" value={v.warranty_until} onChange={set("warranty_until")} className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">صيانة كل (شهر)<input value={v.service_months} onChange={set("service_months")} inputMode="numeric" aria-label="صيانة كل" className={`mt-1 ${field}`} /></label>
      <label className="text-xs text-muted">ملاحظات<input value={v.notes} onChange={set("notes")} className={`mt-1 ${field}`} /></label>
      <div className="lg:col-span-4">
        <button type="button" disabled={pending} data-testid="unit-save" className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white"
          onClick={() => start(async () => {
            const r = await saveUnit({ ...v, service_months: Number(v.service_months) });
            if (!r.ok) return void toast.error(r.error ?? "تعذّر الحفظ");
            toast.success("سُجّل الجهاز"); router.push(`/service/${r.id}`);
          })}>تسجيل الجهاز</button>
      </div>
    </div>
  );
}

export function ServiceDoneButton({ unitId }: { unitId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} data-testid="service-done" className="rounded-lg bg-brand px-3 py-1 text-xs font-semibold text-white" onClick={() => start(async () => { await addVisit({ unit_id: unitId, kind: "maintenance" }); router.refresh(); })}>تمّت الصيانة اليوم</button>;
}

/** A device's record: visits, fault reports, delete. */
export function UnitRecordTools({ unitId, tickets }: { unitId: string; tickets: { id: string; ticket_no: number; problem: string }[] }) {
  const router = useRouter();
  const [kind, setKind] = useState("maintenance");
  const [tech, setTech] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [fix, setFix] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div>
        <div className="mb-2 text-xs font-semibold text-muted">تسجيل زيارة</div>
        <div className="flex flex-wrap gap-2">
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="نوع الزيارة" className={`${field} w-36`}><option value="maintenance">صيانة دورية</option><option value="repair">إصلاح</option><option value="calibration">معايرة</option></select>
          <input value={tech} onChange={(e) => setTech(e.target.value)} placeholder="المهندس" className={`${field} w-32`} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ما أُنجز" aria-label="ملاحظة الزيارة" className={`${field} min-w-40 flex-1`} />
          <button type="button" disabled={pending} data-testid="visit-add" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white"
            onClick={() => start(async () => { await addVisit({ unit_id: unitId, kind, tech, note }); setNote(""); router.refresh(); })}>إضافة</button>
        </div>
      </div>
      <div>
        <div className="mb-2 text-xs font-semibold text-muted">بلاغ عطل</div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={problem} onChange={(e) => setProblem(e.target.value)} placeholder="وصف العطل" aria-label="وصف العطل" className={`${field} min-w-48 flex-1`} />
          <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> عاجل</label>
          <button type="button" disabled={pending} data-testid="ticket-open" className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white"
            onClick={() => start(async () => { const r = await openTicket({ unit_id: unitId, problem, urgent }); if (!r.ok) return void toast.error(r.error ?? ""); setProblem(""); router.refresh(); })}>فتح بلاغ</button>
        </div>
        <ul className="mt-2 flex flex-col gap-1.5 text-sm">
          {tickets.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50/70 px-2 py-1.5">
              <span className="font-mono text-xs">T{t.ticket_no}</span><span className="flex-1">{t.problem}</span>
              <input value={fix[t.id] ?? ""} onChange={(e) => setFix({ ...fix, [t.id]: e.target.value })} placeholder="ما الذي أُصلح؟" aria-label={`إصلاح T${t.ticket_no}`} className="w-48 rounded-md border border-line px-2 py-1 text-xs" />
              <button type="button" disabled={pending} data-testid="ticket-close" className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white"
                onClick={() => start(async () => { const r = await closeTicket(t.id, { fix: fix[t.id] ?? "", tech }); if (!r.ok) return void toast.error(r.error ?? ""); router.refresh(); })}>إغلاق</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
export function DeleteVisitButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} aria-label="حذف الزيارة" className="text-muted hover:text-red-600" onClick={() => start(async () => { await deleteVisit(id); router.refresh(); })}><X className="size-3.5" /></button>;
}
export function DeleteUnitButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} aria-label="حذف الجهاز" className="grid size-8 place-items-center rounded-lg border border-line text-red-600 hover:bg-red-50" onClick={() => { if (confirm("حذف الجهاز وسجلّه؟")) start(async () => { await deleteUnit(id); router.push("/service"); }); }}><Trash2 className="size-4" /></button>;
}
