import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";
import { today } from "@/lib/utils";

/**
 * The labs' devices in the admin panel (the sales station's «أجهزة المختبرات والصيانة»): each
 * device's warranty, the next maintenance (every N months from the last maintenance-like visit or
 * the installation), and what needs attention.
 */
export interface Unit {
  id: string; lab_id: string; lab_name: string; lab_phone: string | null; model: string; serial: string; installed_on: string;
  warranty_until: string | null; service_months: number; sale_id: string | null; sale_no: number | null; notes: string | null; active: boolean;
  last_service: string; next_service: string | null; open_tickets: number;
}
const addMonths = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
export const daysTo = (d: string, from = today()) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export async function units(labId = ""): Promise<Unit[]> {
  await ensurePanel();
  const rows = await query<Omit<Unit, "next_service">>(
    `select u.id, u.lab_id, l.name as lab_name, l.phone as lab_phone, u.model, u.serial, u.installed_on, u.warranty_until, u.service_months,
            u.sale_id, s.sale_no, u.notes, u.active,
            coalesce((select max(v.visit_date) from unit_visits v where v.unit_id = u.id and v.kind <> 'repair'), u.installed_on) as last_service,
            (select count(*)::int from unit_tickets t where t.unit_id = u.id and t.status = 'open') as open_tickets
       from lab_units u join labs l on l.id = u.lab_id left join sales s on s.id = u.sale_id
      where ($1 = '' or u.lab_id::text = $1)
      order by l.name, u.model`, [labId]);
  return rows.map((u) => ({ ...u, next_service: u.active && u.service_months > 0 ? addMonths(u.last_service, u.service_months) : null }));
}

export async function serviceAlerts(warnDays: number) {
  const all = await units();
  const due = all.filter((u) => u.next_service && daysTo(u.next_service) <= warnDays).map((u) => ({ unit: u, days: daysTo(u.next_service!) })).sort((a, b) => a.days - b.days);
  const open = await query<{ id: string; ticket_no: number; unit_id: string; lab_name: string; model: string; problem: string; urgent: boolean; opened: string }>(
    `select t.id, t.ticket_no, t.unit_id, l.name as lab_name, u.model, t.problem, t.urgent, t.opened
       from unit_tickets t join lab_units u on u.id = t.unit_id join labs l on l.id = u.lab_id
      where t.status = 'open' order by t.urgent desc, t.opened`);
  const warranty = all.filter((u) => u.active && u.warranty_until && daysTo(u.warranty_until) >= 0 && daysTo(u.warranty_until) <= warnDays * 2);
  return { due, late: due.filter((d) => d.days < 0), open, warranty };
}
