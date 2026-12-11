"use client";

/**
 * After-sales service («أجهزة المختبرات والصيانة»): every device the company sold or installed at
 * a lab (serial number, installation date, warranty), its maintenance schedule (every N months,
 * with a reminder before it is due), the service visits made, and the fault reports (بلاغات
 * الأعطال) opened and closed. Kept with the rest of the station (backed up and synced).
 */

import { readLS, writeLS, newId, todayYmd, addMonthsYmd, daysUntil } from "@/lib/local/util";
import { kvGet, kvSet } from "@/lib/local/kv";
import { getLabs, getSales, getDeviceTag } from "./store";

export interface Unit {
  id: string;
  lab_id: string;
  lab_name: string;
  /** The device's model (from «الأجهزة» or the device guide, or typed). */
  model: string;
  device_id?: string;
  guide_id?: string;
  serial: string;
  installed_on: string;
  warranty_until?: string;
  /** Maintenance every N months (0: no schedule). */
  service_months: number;
  /** The invoice it was sold on. */
  sale_id?: string;
  notes?: string;
  active: boolean;
  created_at: number;
}
export type VisitKind = "install" | "maintenance" | "repair" | "calibration";
export const VISIT_LABEL: Record<VisitKind, string> = { install: "تنصيب", maintenance: "صيانة دورية", repair: "إصلاح", calibration: "معايرة" };
export interface Visit { id: string; unit_id: string; date: string; kind: VisitKind; tech: string | null; note: string | null; ticket_id?: string; created_at: number }
export interface Ticket {
  id: string; ticket_no: number; ticket_ref: string; unit_id: string; lab_id: string; lab_name: string;
  opened: string; problem: string; urgent: boolean; status: "open" | "done";
  closed?: string; fix?: string | null; tech?: string | null; created_at: number;
}

export const SK = { units: "station.units.v1", visits: "station.visits.v1", tickets: "station.tickets.v1", ticketCounter: "station.ticketCounter.v1" };
export const getUnits = () => readLS<Unit[]>(SK.units, []);
export const getVisits = () => readLS<Visit[]>(SK.visits, []);
export const getTickets = () => readLS<Ticket[]>(SK.tickets, []);
const ok = (d: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(d ?? ""));
const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

/** The last maintenance-like visit (or the installation). */
export function lastService(u: Unit, visits = getVisits()): string {
  const mine = visits.filter((v) => v.unit_id === u.id && v.kind !== "repair").map((v) => v.date).sort();
  return mine.at(-1) ?? u.installed_on;
}
/** The next maintenance date (null: no schedule). */
export function nextService(u: Unit, visits = getVisits()): string | null {
  return u.active && u.service_months > 0 ? addMonthsYmd(lastService(u, visits), u.service_months) : null;
}
export type Warranty = "none" | "active" | "ending" | "ended";
export function warrantyState(u: Unit, warnDays = 30): Warranty {
  if (!u.warranty_until) return "none";
  const d = daysUntil(u.warranty_until);
  return d < 0 ? "ended" : d <= warnDays ? "ending" : "active";
}

export async function saveUnit(v: Partial<Unit> & { lab_name: string; model: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const model = s(v.model, 120), serial = s(v.serial, 80);
  if (!model) return { ok: false, error: "اكتب اسم الجهاز" };
  const lab = getLabs().find((l) => l.id === v.lab_id) ?? getLabs().find((l) => l.name.trim() === s(v.lab_name, 120));
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const units = getUnits();
  if (serial && units.some((u) => u.id !== v.id && u.serial.toLowerCase() === serial.toLowerCase() && u.model === model)) return { ok: false, error: "هذا الرقم التسلسلي مسجّل لجهاز آخر" };
  const base = {
    lab_id: lab.id, lab_name: lab.name, model, serial,
    device_id: v.device_id || undefined, guide_id: v.guide_id || undefined,
    installed_on: ok(v.installed_on) ? String(v.installed_on) : todayYmd(),
    warranty_until: ok(v.warranty_until) ? String(v.warranty_until) : undefined,
    service_months: Math.min(60, Math.max(0, Math.round(Number(v.service_months) || 0))),
    sale_id: v.sale_id && getSales().some((x) => x.id === v.sale_id) ? v.sale_id : undefined,
    notes: s(v.notes, 500) || undefined, active: v.active !== false,
  };
  const old = v.id ? units.find((u) => u.id === v.id) : undefined;
  if (old) { writeLS(SK.units, units.map((u) => (u.id === old.id ? { ...u, ...base } : u))); return { ok: true, id: old.id }; }
  const u: Unit = { id: newId(), ...base, created_at: Date.now() };
  writeLS(SK.units, [...units, u]);
  writeLS(SK.visits, [...getVisits(), { id: newId(), unit_id: u.id, date: u.installed_on, kind: "install", tech: null, note: null, created_at: Date.now() } satisfies Visit]);
  return { ok: true, id: u.id };
}
export async function deleteUnit(id: string): Promise<void> {
  writeLS(SK.units, getUnits().filter((u) => u.id !== id));
  writeLS(SK.visits, getVisits().filter((v) => v.unit_id !== id));
  writeLS(SK.tickets, getTickets().filter((t) => t.unit_id !== id));
}

export async function addVisit(v: { unit_id: string; date?: string; kind: VisitKind; tech?: string; note?: string; ticket_id?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!getUnits().some((u) => u.id === v.unit_id)) return { ok: false, error: "الجهاز غير موجود" };
  const x: Visit = { id: newId(), unit_id: v.unit_id, date: ok(v.date) ? String(v.date) : todayYmd(), kind: v.kind in VISIT_LABEL ? v.kind : "maintenance", tech: s(v.tech, 80) || null, note: s(v.note, 500) || null, ticket_id: v.ticket_id, created_at: Date.now() };
  writeLS(SK.visits, [...getVisits(), x]);
  return { ok: true, id: x.id };
}
export async function deleteVisit(id: string): Promise<void> { writeLS(SK.visits, getVisits().filter((v) => v.id !== id)); }

/** This device's next fault-report number: its letter (Settings), then T and the number. */
function nextTicketNo(tickets: Ticket[]): { no: number; ref: string } {
  const tag = getDeviceTag();
  const mine = tickets.filter((t) => t.ticket_ref.startsWith(tag ? `${tag}-T` : "T"));
  const last = Math.max(0, Number(kvGet(SK.ticketCounter)) || 0, ...mine.map((t) => t.ticket_no || 0));
  kvSet(SK.ticketCounter, String(last + 1));
  return { no: last + 1, ref: `${tag ? `${tag}-` : ""}T${last + 1}` };
}
export async function openTicket(v: { unit_id: string; problem: string; urgent?: boolean; date?: string }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = getUnits().find((x) => x.id === v.unit_id);
  if (!u) return { ok: false, error: "اختر الجهاز" };
  const problem = s(v.problem, 500);
  if (!problem) return { ok: false, error: "اكتب وصف العطل" };
  const tickets = getTickets();
  const num = nextTicketNo(tickets);
  const t: Ticket = { id: newId(), ticket_no: num.no, ticket_ref: num.ref, unit_id: u.id, lab_id: u.lab_id, lab_name: u.lab_name, opened: ok(v.date) ? String(v.date) : todayYmd(), problem, urgent: !!v.urgent, status: "open", created_at: Date.now() };
  writeLS(SK.tickets, [...tickets, t]);
  return { ok: true, id: t.id };
}
/** Close a fault report: its fix is written as a repair visit on the device. */
export async function closeTicket(id: string, v: { fix: string; tech?: string; date?: string }): Promise<{ ok: boolean; error?: string }> {
  const t = getTickets().find((x) => x.id === id);
  if (!t || t.status !== "open") return { ok: false, error: "البلاغ مغلق" };
  const date = ok(v.date) ? String(v.date) : todayYmd();
  writeLS(SK.tickets, getTickets().map((x) => (x.id === id ? { ...x, status: "done" as const, closed: date, fix: s(v.fix, 500) || null, tech: s(v.tech, 80) || null } : x)));
  await addVisit({ unit_id: t.unit_id, date, kind: "repair", tech: v.tech, note: `${t.ticket_ref}: ${s(v.fix, 480)}`, ticket_id: t.id });
  return { ok: true };
}
export async function reopenTicket(id: string): Promise<void> {
  writeLS(SK.tickets, getTickets().map((x) => (x.id === id ? { ...x, status: "open" as const, closed: undefined, fix: null } : x)));
  writeLS(SK.visits, getVisits().filter((v) => v.ticket_id !== id));
}
export async function deleteTicket(id: string): Promise<void> {
  writeLS(SK.tickets, getTickets().filter((t) => t.id !== id));
  writeLS(SK.visits, getVisits().filter((v) => v.ticket_id !== id));
}

/** What needs attention: maintenance due (or late) within `warnDays`, open fault reports, warranties ending. */
export function serviceAlerts(warnDays = 14, today = todayYmd()) {
  const visits = getVisits();
  const due = getUnits().map((u) => ({ unit: u, next: nextService(u, visits) }))
    .filter((x): x is { unit: Unit; next: string } => !!x.next && daysUntil(x.next) <= warnDays)
    .map((x) => ({ ...x, days: daysUntil(x.next) }))
    .sort((a, b) => a.next.localeCompare(b.next));
  const open = getTickets().filter((t) => t.status === "open").sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.opened.localeCompare(b.opened));
  const warranty = getUnits().filter((u) => u.active && warrantyState(u, warnDays * 2) === "ending");
  return { due, late: due.filter((d) => d.next < today), open, warranty };
}
