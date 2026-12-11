"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { addDays } from "@/lib/panel/cash";
import { nowTime } from "@/lib/panel/operations";

type Res = { ok: boolean; error?: string; id?: string };
const UUID = /^[0-9a-f-]{36}$/i;
const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const hhmm = (v: unknown, d: string) => (/^\d{2}:\d{2}$/.test(String(v ?? "")) ? String(v) : d);
const refresh = () => { for (const p of ["/deliveries", "/calendar", "/staff", "/today"]) revalidatePath(p); };

/** The delivery desk: an invoice moves prepare → shipped (driver, day) → delivered (who received it). */
export async function setDelivery(saleId: string, v: { status: string; planned_date?: string; driver?: string; receiver?: string; note?: string }): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  if (!UUID.test(String(saleId)) || !(await queryOne(`select 1 from sales where id = $1 and status = 'done'`, [saleId]))) return { ok: false, error: "الفاتورة غير موجودة" };
  const status = ["prepare", "shipped", "delivered", "failed"].includes(String(v?.status)) ? String(v.status) : "";
  if (!status) return { ok: false };
  const planned = isoDate(v?.planned_date) || (status === "shipped" ? today() : null);
  await query(
    `insert into deliveries (sale_id, status, planned_date, driver, receiver, note, updated_by, shipped_at, delivered_at)
     values ($1, $2, $3, $4, $5, $6, $7, case when $2 in ('shipped', 'delivered') then now() end, case when $2 = 'delivered' then now() end)
     on conflict (sale_id) do update set status = excluded.status,
       planned_date = coalesce(excluded.planned_date, deliveries.planned_date), driver = coalesce(excluded.driver, deliveries.driver),
       receiver = coalesce(excluded.receiver, deliveries.receiver), note = coalesce(excluded.note, deliveries.note), updated_by = excluded.updated_by,
       shipped_at = case when excluded.status in ('shipped', 'delivered') then coalesce(deliveries.shipped_at, now()) else deliveries.shipped_at end,
       delivered_at = case when excluded.status = 'delivered' then now() else null end`,
    [saleId, status, planned, txt(v?.driver, 80), txt(v?.receiver, 80), txt(v?.note, 200), u.id]);
  await logAudit(`delivery.${status}`, "sale", saleId, { driver: v?.driver ?? null, receiver: v?.receiver ?? null });
  refresh();
  return { ok: true };
}

/** A calendar entry of the company's own: a rep's visit to a lab, or a reminder. */
export async function addCalendarEvent(v: { day: string; time?: string; kind?: string; title: string; lab_id?: string; who?: string }): Promise<Res> {
  const u = await requireRole("sales", "accountant");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const title = String(v?.title ?? "").trim().slice(0, 160);
  const day = isoDate(v?.day);
  if (!title || !day) return { ok: false, error: "اكتب العنوان واليوم" };
  const r = await queryOne<{ id: string }>(`insert into calendar_events (day, at_time, kind, title, lab_id, who, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [day, /^\d{2}:\d{2}$/.test(String(v.time ?? "")) ? v.time : null, v.kind === "visit" ? "visit" : "note", title, UUID.test(String(v.lab_id ?? "")) ? v.lab_id : null, txt(v.who, 80), u.id]);
  refresh();
  return { ok: true, id: r?.id };
}
export async function toggleCalendarEvent(id: string): Promise<Res> {
  if (!(await requireRole("sales", "accountant"))) return { ok: false };
  await ensurePanel();
  await query(`update calendar_events set done = not done where id = $1`, [String(id)]);
  refresh();
  return { ok: true };
}
export async function deleteCalendarEvent(id: string): Promise<Res> {
  if (!(await requireRole("sales", "accountant"))) return { ok: false };
  await ensurePanel();
  await query(`delete from calendar_events where id = $1`, [String(id)]);
  refresh();
  return { ok: true };
}

/** The staff (the admin's): name, phone, job. */
export async function saveStaff(v: { id?: string; name: string; phone?: string; job?: string }): Promise<Res> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "للمدير فقط" };
  await ensurePanel();
  const name = String(v?.name ?? "").trim().slice(0, 80);
  if (!name) return { ok: false, error: "اكتب الاسم" };
  if (v.id && UUID.test(v.id)) await query(`update staff set name = $1, phone = $2, job = $3 where id = $4`, [name, txt(v.phone, 40), txt(v.job, 60), v.id]);
  else v.id = (await queryOne<{ id: string }>(`insert into staff (name, phone, job) values ($1,$2,$3) returning id`, [name, txt(v.phone, 40), txt(v.job, 60)]))!.id;
  await logAudit("staff.saved", "staff", v.id ?? null, { name });
  refresh();
  return { ok: true, id: v.id };
}
export async function setStaffActive(id: string, active: boolean): Promise<Res> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  await query(`update staff set is_active = $2 where id = $1`, [String(id), !!active]);
  refresh();
  return { ok: true };
}

/** A shift (or the same shift on several days in a row). */
export async function addShift(v: { staff_id: string; day: string; start?: string; end?: string; days?: number; note?: string }): Promise<Res> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  await ensurePanel();
  const day = isoDate(v?.day);
  if (!UUID.test(String(v?.staff_id)) || !day) return { ok: false, error: "اختر الموظف واليوم" };
  const n = Math.min(31, Math.max(1, Math.round(Number(v.days) || 1)));
  for (let i = 0; i < n; i++)
    await query(`insert into staff_shifts (staff_id, day, start_time, end_time, note) values ($1,$2,$3,$4,$5)`, [v.staff_id, addDays(day, i), hhmm(v.start, "08:00"), hhmm(v.end, "16:00"), txt(v.note, 120)]);
  refresh();
  return { ok: true };
}
export async function deleteShift(id: string): Promise<Res> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  await query(`delete from staff_shifts where id = $1`, [String(id)]);
  refresh();
  return { ok: true };
}
/** Someone covers a shift (or nobody: back to its owner). */
export async function setSubstitute(shiftId: string, staffId: string | null): Promise<Res> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  await query(`update staff_shifts set substitute_id = $2 where id = $1`, [String(shiftId), staffId && UUID.test(staffId) ? staffId : null]);
  refresh();
  return { ok: true };
}

/** Attendance: check in / check out (the time now), or a day marked absent / on leave. */
export async function markAttendance(v: { staff_id: string; day?: string; action: "in" | "out" | "absent" | "leave" | "clear"; late?: boolean }): Promise<Res> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  await ensurePanel();
  const day = isoDate(v?.day, today());
  if (!UUID.test(String(v?.staff_id))) return { ok: false };
  const t = nowTime();
  if (v.action === "clear") await query(`delete from staff_attendance where staff_id = $1 and day = $2`, [v.staff_id, day]);
  else if (v.action === "in") {
    // Late when checking in after the shift's start.
    const sh = await queryOne<{ start_time: string }>(`select start_time from staff_shifts where (staff_id = $1 or substitute_id = $1) and day = $2 order by start_time limit 1`, [v.staff_id, day]);
    const status = sh && t > sh.start_time ? "late" : "present";
    await query(`insert into staff_attendance (staff_id, day, status, check_in) values ($1,$2,$3,$4) on conflict (staff_id, day) do update set status = excluded.status, check_in = excluded.check_in`, [v.staff_id, day, status, t]);
  } else if (v.action === "out") {
    await query(`insert into staff_attendance (staff_id, day, status, check_out) values ($1,$2,'present',$3) on conflict (staff_id, day) do update set check_out = excluded.check_out`, [v.staff_id, day, t]);
  } else await query(`insert into staff_attendance (staff_id, day, status) values ($1,$2,$3) on conflict (staff_id, day) do update set status = excluded.status, check_in = null, check_out = null`, [v.staff_id, day, v.action]);
  refresh();
  return { ok: true };
}
