import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";
import { getPanelPrefs } from "./prefs";
import { labAccounts } from "./finance";
import { units } from "./service";
import { addDays } from "./cash";
import { today } from "@/lib/utils";

export const DELIVERY_STATUS: Record<string, { label: string; tone: "neutral" | "warn" | "brand" | "danger" | "info" }> = {
  new: { label: "جديد", tone: "neutral" },
  prepare: { label: "قيد التجهيز", tone: "warn" },
  shipped: { label: "في الطريق", tone: "info" },
  delivered: { label: "سُلّم", tone: "brand" },
  failed: { label: "تعذّر التسليم", tone: "danger" },
};
export const ATTENDANCE: Record<string, string> = { present: "حاضر", late: "متأخر", absent: "غائب", leave: "إجازة" };
export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const weekday = (d: string) => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()];
/** The week (Saturday → Friday, as in Iraq) holding a day. */
export function weekStart(d: string) { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return addDays(d, -((w + 1) % 7)); }
export const nowTime = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());

export interface DeliveryRow {
  sale_id: string; sale_no: number; sale_date: string; lab_name: string; lab_phone: string | null; lab_address: string | null; net: number; lines: number;
  status: string; planned_date: string | null; driver: string | null; receiver: string | null; note: string | null; shipped_at: string | null; delivered_at: string | null;
}
/** The delivery desk: the last weeks' invoices (and any still on the way), with where each stands. */
export async function deliveryDesk(status = ""): Promise<DeliveryRow[]> {
  await ensurePanel();
  return query<DeliveryRow>(
    `select s.id as sale_id, s.sale_no, s.sale_date::text, s.lab_name, l.phone as lab_phone, l.address as lab_address, s.net_total::float as net,
            (select count(*)::int from sale_items i where i.sale_id = s.id) as lines,
            coalesce(d.status, 'new') as status, d.planned_date::text, d.driver, d.receiver, d.note, d.shipped_at::text, d.delivered_at::text
       from sales s left join deliveries d on d.sale_id = s.id left join labs l on l.id = s.lab_id
      where s.status = 'done' and (s.sale_date >= current_date - 45 or (d.status is not null and d.status not in ('delivered')))
        and ($1 = '' or coalesce(d.status, 'new') = $1 or ($1 = 'open' and coalesce(d.status, 'new') in ('new', 'prepare', 'shipped', 'failed')))
      order by case coalesce(d.status, 'new') when 'failed' then 0 when 'shipped' then 1 when 'prepare' then 2 when 'new' then 3 else 4 end,
               d.planned_date nulls last, s.sale_no desc
      limit 300`, [status]);
}

export interface CalEvent { day: string; time?: string | null; kind: "delivery" | "visit" | "note" | "service" | "debt" | "po" | "stocktake" | "shift"; title: string; sub?: string; href?: string; id?: string; done?: boolean; late?: boolean }
export const CAL_KIND: Record<CalEvent["kind"], { label: string; color: string }> = {
  delivery: { label: "توصيل", color: "#0ea5e9" },
  visit: { label: "زيارة مندوب", color: "#8b5cf6" },
  note: { label: "تذكير", color: "#64748b" },
  service: { label: "صيانة مستحقة", color: "#f59e0b" },
  debt: { label: "استحقاق دين", color: "#ef4444" },
  po: { label: "وصول طلبية", color: "#14b8a6" },
  stocktake: { label: "جرد", color: "#22c55e" },
  shift: { label: "مناوبة", color: "#a3a3a3" },
};

/** Everything that falls on the days from → to: deliveries, rep visits and reminders, maintenance
 *  due, credit invoices due, orders expected, the stocktake, and the shifts. What is late (before
 *  today and not done) shows on today. */
export async function calendar(from: string, to: string): Promise<CalEvent[]> {
  await ensurePanel();
  const now = today();
  const pin = (d: string) => (d < now && from <= now && now <= to ? now : d);
  const [dels, evs, accs, us, pos, prefs, lastCount, shifts] = await Promise.all([
    query<{ sale_id: string; sale_no: number; lab_name: string; planned_date: string; status: string; driver: string | null }>(
      `select d.sale_id, s.sale_no, s.lab_name, d.planned_date::text, d.status, d.driver from deliveries d join sales s on s.id = d.sale_id
        where s.status = 'done' and d.planned_date is not null and ((d.planned_date between $1 and $2) or (d.status in ('prepare', 'shipped') and d.planned_date < $3))`, [from, to, now]),
    query<{ id: string; day: string; at_time: string | null; kind: "visit" | "note"; title: string; lab_name: string | null; who: string | null; done: boolean; lab_id: string | null }>(
      `select e.id, e.day::text, e.at_time, e.kind, e.title, l.name as lab_name, e.who, e.done, e.lab_id from calendar_events e left join labs l on l.id = e.lab_id
        where e.day between $1 and $2 order by e.day, e.at_time nulls first`, [from, to]),
    labAccounts(),
    units(),
    query<{ id: string; po_no: number; supplier_name: string | null; expected_date: string }>(
      `select id, po_no, supplier_name, expected_date::text from purchase_orders where status in ('sent', 'partial') and expected_date is not null and (expected_date between $1 and $2 or expected_date < $3)`, [from, to, now]),
    getPanelPrefs(),
    query<{ d: string | null }>(`select max(count_date)::text as d from stock_counts`),
    query<{ day: string; start_time: string; end_time: string; name: string; sub: string | null }>(
      `select sh.day::text, sh.start_time, sh.end_time, st.name, sb.name as sub from staff_shifts sh join staff st on st.id = sh.staff_id left join staff sb on sb.id = sh.substitute_id
        where sh.day between $1 and $2 order by sh.start_time`, [from, to]),
  ]);
  const inRange = (d: string) => d >= from && d <= to;
  const out: CalEvent[] = [];
  for (const d of dels) out.push({ day: pin(d.planned_date), kind: "delivery", title: `توصيل فاتورة #${d.sale_no} — ${d.lab_name}`, sub: [DELIVERY_STATUS[d.status]?.label, d.driver].filter(Boolean).join(" · "), href: "/deliveries", done: d.status === "delivered", late: d.planned_date < now && d.status !== "delivered" });
  for (const e of evs) out.push({ day: e.day, time: e.at_time, kind: e.kind, title: e.title, sub: [e.lab_name, e.who].filter(Boolean).join(" · ") || undefined, href: e.lab_id ? `/statement/${e.lab_id}` : undefined, id: e.id, done: e.done });
  for (const a of accs) for (const c of a.credits) if (c.remaining > 0 && c.due_date && (inRange(c.due_date) || (c.due_date < now && from <= now && now <= to)))
    out.push({ day: pin(c.due_date), kind: "debt", title: `استحقاق فاتورة #${c.sale_no} — ${a.name}`, sub: `المتبقي ${Math.round(c.remaining).toLocaleString("en-US")}`, href: `/statement/${a.id}`, late: c.late });
  for (const u of us) if (u.next_service && (inRange(u.next_service) || (u.next_service < now && from <= now && now <= to)))
    out.push({ day: pin(u.next_service), kind: "service", title: `صيانة ${u.model} — ${u.lab_name}`, sub: u.serial || undefined, href: `/service/${u.id}`, late: u.next_service < now });
  for (const p of pos) out.push({ day: pin(p.expected_date), kind: "po", title: `وصول أمر الشراء PO-${p.po_no}`, sub: p.supplier_name ?? undefined, href: `/purchase-orders/${p.id}`, late: p.expected_date < now });
  const lc = lastCount[0]?.d;
  const nextCount = lc ? addDays(lc, prefs.stocktakeEveryDays) : now;
  if (inRange(nextCount) || (nextCount < now && from <= now && now <= to)) out.push({ day: pin(nextCount), kind: "stocktake", title: "الجرد الدوري", sub: lc ? `آخر جرد ${lc}` : "لم يُجرَد بعد", href: "/stocktake", late: nextCount < now });
  for (const s of shifts) out.push({ day: s.day, time: s.start_time, kind: "shift", title: `${s.sub ? `${s.sub} (بدل ${s.name})` : s.name}`, sub: `${s.start_time}–${s.end_time}`, href: "/staff" });
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? ""));
}

export interface StaffRow { id: string; name: string; phone: string | null; job: string | null; is_active: boolean }
export async function staffList(): Promise<StaffRow[]> {
  await ensurePanel();
  return query<StaffRow>(`select id, name, phone, job, is_active from staff order by is_active desc, name`);
}
export async function shiftsBetween(from: string, to: string) {
  await ensurePanel();
  return query<{ id: string; staff_id: string; day: string; start_time: string; end_time: string; substitute_id: string | null; sub_name: string | null; note: string | null }>(
    `select sh.id, sh.staff_id, sh.day::text, sh.start_time, sh.end_time, sh.substitute_id, sb.name as sub_name, sh.note
       from staff_shifts sh left join staff sb on sb.id = sh.substitute_id where sh.day between $1 and $2 order by sh.start_time`, [from, to]);
}
export async function attendanceOf(from: string, to: string) {
  await ensurePanel();
  return query<{ staff_id: string; day: string; status: string; check_in: string | null; check_out: string | null; note: string | null }>(
    `select staff_id, day::text, status, check_in, check_out, note from staff_attendance where day between $1 and $2`, [from, to]);
}
