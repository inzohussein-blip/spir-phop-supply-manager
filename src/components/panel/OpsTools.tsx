"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, LogIn, LogOut, PackageCheck, Plus, Truck, Trash2, X, Undo2 } from "lucide-react";
import { addCalendarEvent, addShift, deleteCalendarEvent, deleteShift, markAttendance, saveStaff, setDelivery, setStaffActive, setSubstitute, toggleCalendarEvent } from "@/app/actions/operations";

const field = "rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm outline-none focus:border-brand";
const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
const ghost = "inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs hover:bg-canvas disabled:opacity-50";

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string) =>
    start(async () => { const r = await fn(); if (!r.ok) return void toast.error(r.error ?? "تعذّر"); if (done) toast.success(done); router.refresh(); });
  return { pending, run };
}

/** One invoice on the delivery desk: the next step for it. */
export function DeliveryActions({ saleId, status, driver, planned, today }: { saleId: string; status: string; driver: string | null; planned: string | null; today: string }) {
  const { pending, run } = useAct();
  const [d, setD] = useState(driver ?? "");
  const [day, setDay] = useState(planned ?? today);
  const [who, setWho] = useState("");
  if (status === "new") return <button type="button" disabled={pending} className={btn} data-testid="delivery-prepare" onClick={() => run(() => setDelivery(saleId, { status: "prepare" }))}><PackageCheck className="size-4" /> تجهيز</button>;
  if (status === "prepare" || status === "failed")
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <input value={d} onChange={(e) => setD(e.target.value)} placeholder="الموصِّل" aria-label="الموصِّل" className={`${field} w-28`} />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="يوم التوصيل" className={`${field} w-36`} />
        <button type="button" disabled={pending} className={btn} data-testid="delivery-ship" onClick={() => run(() => setDelivery(saleId, { status: "shipped", driver: d, planned_date: day }))}><Truck className="size-4" /> شحن</button>
      </div>
    );
  if (status === "shipped")
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="المستلم في المختبر" aria-label="المستلم" className={`${field} w-36`} />
        <button type="button" disabled={pending} className={btn} data-testid="delivery-deliver" onClick={() => run(() => setDelivery(saleId, { status: "delivered", receiver: who }), "سُجّل التسليم")}><Check className="size-4" /> تم التسليم</button>
        <button type="button" disabled={pending} className={`${ghost} text-red-600`} data-testid="delivery-fail" onClick={() => { const n = window.prompt("سبب تعذّر التسليم؟") ?? ""; run(() => setDelivery(saleId, { status: "failed", note: n })); }}><X className="size-3.5" /> تعذّر</button>
      </div>
    );
  return <button type="button" disabled={pending} className={ghost} onClick={() => run(() => setDelivery(saleId, { status: "shipped" }))}><Undo2 className="size-3.5" /> تراجع</button>;
}

/** A rep's visit or a reminder on the calendar. */
export function CalendarEventForm({ labs, day }: { labs: { id: string; name: string }[]; day: string }) {
  const { pending, run } = useAct();
  const blank = { day, time: "", kind: "visit", title: "", lab_id: "", who: "" };
  const [v, setV] = useState(blank);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((c) => ({ ...c, [k]: e.target.value }));
  return (
    <form data-testid="cal-form" className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await addCalendarEvent(v); if (r.ok) setV({ ...blank, day: v.day }); return r; }, "أُضيف إلى التقويم"); }}>
      <select value={v.kind} onChange={set("kind")} aria-label="نوع الموعد" className={field}><option value="visit">زيارة مندوب</option><option value="note">تذكير</option></select>
      <input value={v.title} onChange={set("title")} required placeholder="العنوان (عرض جهاز، تحصيل، متابعة…)" aria-label="عنوان الموعد" className={`${field} min-w-56 flex-1`} />
      <select value={v.lab_id} onChange={set("lab_id")} aria-label="المختبر" className={`${field} max-w-48`}><option value="">— مختبر —</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <input value={v.who} onChange={set("who")} placeholder="المندوب / المسؤول" aria-label="المسؤول" className={`${field} w-36`} />
      <input type="date" value={v.day} onChange={set("day")} aria-label="يوم الموعد" className={field} />
      <input type="time" value={v.time} onChange={set("time")} aria-label="الوقت" className={field} />
      <button type="submit" disabled={pending} className={btn}><Plus className="size-4" /> إضافة</button>
    </form>
  );
}

export function CalEventButtons({ id, done }: { id: string; done: boolean }) {
  const { pending, run } = useAct();
  return (
    <span className="no-print inline-flex gap-0.5">
      <button type="button" disabled={pending} aria-label={done ? "إلغاء الإنجاز" : "تم"} title={done ? "إلغاء الإنجاز" : "تم"} className="grid size-6 place-items-center rounded text-muted hover:text-brand-dark" data-testid="cal-done" onClick={() => run(() => toggleCalendarEvent(id))}><Check className="size-3.5" /></button>
      <button type="button" disabled={pending} aria-label="حذف" title="حذف" className="grid size-6 place-items-center rounded text-muted hover:text-red-600" onClick={() => { if (window.confirm("حذف هذا الموعد؟")) run(() => deleteCalendarEvent(id)); }}><Trash2 className="size-3.5" /></button>
    </span>
  );
}

export function StaffForm() {
  const { pending, run } = useAct();
  const [v, setV] = useState({ name: "", phone: "", job: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((c) => ({ ...c, [k]: e.target.value }));
  return (
    <form data-testid="staff-form" className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await saveStaff(v); if (r.ok) setV({ name: "", phone: "", job: "" }); return r; }, "أُضيف الموظف"); }}>
      <input value={v.name} onChange={set("name")} required placeholder="الاسم" aria-label="اسم الموظف" className={`${field} min-w-44 flex-1`} />
      <input value={v.job} onChange={set("job")} placeholder="العمل (مخزن، توصيل، مبيعات…)" aria-label="عمل الموظف" className={`${field} w-48`} />
      <input value={v.phone} onChange={set("phone")} placeholder="الهاتف" aria-label="هاتف الموظف" dir="ltr" className={`${field} w-36`} />
      <button type="submit" disabled={pending} className={btn}><Plus className="size-4" /> إضافة موظف</button>
    </form>
  );
}

export function StaffActive({ id, active }: { id: string; active: boolean }) {
  const { pending, run } = useAct();
  return <button type="button" disabled={pending} className={ghost} onClick={() => run(() => setStaffActive(id, !active))}>{active ? "إيقاف" : "تفعيل"}</button>;
}

export function ShiftForm({ staff, day }: { staff: { id: string; name: string }[]; day: string }) {
  const { pending, run } = useAct();
  const [v, setV] = useState({ staff_id: "", day, start: "08:00", end: "16:00", days: "1" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((c) => ({ ...c, [k]: e.target.value }));
  return (
    <form data-testid="shift-form" className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(() => addShift({ ...v, days: Number(v.days) }), "أُضيفت المناوبة"); }}>
      <select value={v.staff_id} onChange={set("staff_id")} required aria-label="موظف المناوبة" className={field}><option value="">الموظف…</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <input type="date" value={v.day} onChange={set("day")} aria-label="يوم المناوبة" className={field} />
      <input type="time" value={v.start} onChange={set("start")} aria-label="من" className={field} />
      <input type="time" value={v.end} onChange={set("end")} aria-label="إلى" className={field} />
      <label className="flex items-center gap-1 text-xs text-muted">لمدة<input value={v.days} onChange={set("days")} inputMode="numeric" aria-label="عدد الأيام" className={`${field} w-14`} />يوم</label>
      <button type="submit" disabled={pending} className={btn}><Plus className="size-4" /> مناوبة</button>
    </form>
  );
}

/** A shift in the week grid: its hours, who covers it, delete. */
export function ShiftChip({ id, start, end, subId, staff }: { id: string; start: string; end: string; subId: string | null; staff: { id: string; name: string }[] }) {
  const { pending, run } = useAct();
  return (
    <div className="mb-1 rounded-md border border-line bg-canvas px-1.5 py-1 text-[11px]" data-testid="shift">
      <div className="flex items-center justify-between gap-1"><span className="tabular-nums" dir="ltr">{start}–{end}</span>
        <button type="button" disabled={pending} aria-label="حذف المناوبة" className="no-print text-muted hover:text-red-600" onClick={() => run(() => deleteShift(id))}><X className="size-3" /></button></div>
      <select value={subId ?? ""} disabled={pending} onChange={(e) => run(() => setSubstitute(id, e.target.value || null))} aria-label="البديل" className="no-print mt-0.5 w-full rounded border border-line bg-surface px-1 text-[11px]">
        <option value="">بلا بديل</option>{staff.map((s) => <option key={s.id} value={s.id}>بديل: {s.name}</option>)}
      </select>
    </div>
  );
}

export function AttendanceButtons({ staffId, day, rec }: { staffId: string; day: string; rec: { status: string; check_in: string | null; check_out: string | null } | null }) {
  const { pending, run } = useAct();
  const act = (a: "in" | "out" | "absent" | "leave" | "clear") => run(() => markAttendance({ staff_id: staffId, day, action: a }));
  return (
    <div className="flex flex-wrap gap-1">
      {!rec?.check_in && rec?.status !== "absent" && rec?.status !== "leave" && <button type="button" disabled={pending} className={ghost} data-testid="att-in" onClick={() => act("in")}><LogIn className="size-3.5" /> حضور</button>}
      {rec?.check_in && !rec.check_out && <button type="button" disabled={pending} className={ghost} data-testid="att-out" onClick={() => act("out")}><LogOut className="size-3.5" /> انصراف</button>}
      {!rec && <button type="button" disabled={pending} className={ghost} data-testid="att-absent" onClick={() => act("absent")}>غائب</button>}
      {!rec && <button type="button" disabled={pending} className={ghost} onClick={() => act("leave")}>إجازة</button>}
      {rec && <button type="button" disabled={pending} className={ghost} aria-label="مسح" onClick={() => act("clear")}><Undo2 className="size-3.5" /></button>}
    </div>
  );
}
