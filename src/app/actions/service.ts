"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";

const KINDS = ["install", "maintenance", "repair", "calibration"] as const;
const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
function touched() { for (const p of ["/service", "/today"]) revalidatePath(p); }

/** Register a device at a lab (new, or `id`); a new one gets its installation visit. */
export async function saveUnit(v: { id?: string; lab_id: string; model: string; serial?: string; installed_on?: string; warranty_until?: string; service_months?: number; sale_id?: string; notes?: string; active?: boolean }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const model = s(v.model, 120);
  if (!model) return { ok: false, error: "اكتب اسم الجهاز" };
  const lab = await queryOne<{ id: string }>(`select id from labs where id = $1`, [s(v.lab_id, 60)]);
  if (!lab) return { ok: false, error: "اختر المختبر" };
  const serial = s(v.serial, 80);
  if (serial && await queryOne(`select 1 from lab_units where lower(serial) = lower($1) and model = $2 and id::text <> $3`, [serial, model, v.id ?? ""])) return { ok: false, error: "هذا الرقم التسلسلي مسجّل لجهاز آخر" };
  const vals = [lab.id, model, serial, isoDate(v.installed_on, today()), isoDate(v.warranty_until) || null, Math.min(60, Math.max(0, Math.round(Number(v.service_months) || 0))),
    v.sale_id && /^[0-9a-f-]{36}$/i.test(v.sale_id) ? v.sale_id : null, s(v.notes, 500) || null, v.active !== false];
  const id = await tx(async (c) => {
    if (v.id) {
      await c.query(`update lab_units set lab_id=$2, model=$3, serial=$4, installed_on=$5, warranty_until=$6, service_months=$7, sale_id=$8, notes=$9, active=$10 where id=$1`, [v.id, ...vals]);
      return v.id;
    }
    const r = await c.query(`insert into lab_units (lab_id, model, serial, installed_on, warranty_until, service_months, sale_id, notes, active) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, vals);
    const uid = String(r.rows[0].id);
    await c.query(`insert into unit_visits (unit_id, visit_date, kind) values ($1,$2,'install')`, [uid, vals[3]]);
    return uid;
  });
  await logAudit(v.id ? "unit.updated" : "unit.created", "unit", id, { model });
  touched();
  return { ok: true, id };
}
export async function deleteUnit(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole())) return { ok: false };
  await ensurePanel();
  await query(`delete from lab_units where id = $1`, [id]);
  await logAudit("unit.deleted", "unit", id);
  touched();
  return { ok: true };
}

export async function addVisit(v: { unit_id: string; kind: string; date?: string; tech?: string; note?: string }): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const kind = (KINDS as readonly string[]).includes(v.kind) ? v.kind : "maintenance";
  await query(`insert into unit_visits (unit_id, visit_date, kind, tech, note) values ($1,$2,$3,$4,$5)`, [v.unit_id, isoDate(v.date, today()), kind, s(v.tech, 80) || null, s(v.note, 500) || null]);
  await logAudit("unit.visit", "unit", v.unit_id, { kind });
  touched();
  return { ok: true };
}
export async function deleteVisit(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`delete from unit_visits where id = $1 and kind <> 'install' and ticket_id is null`, [id]);
  touched();
  return { ok: true };
}

export async function openTicket(v: { unit_id: string; problem: string; urgent?: boolean }): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const problem = s(v.problem, 500);
  if (!problem) return { ok: false, error: "اكتب وصف العطل" };
  await query(`insert into unit_tickets (unit_id, problem, urgent) values ($1,$2,$3)`, [v.unit_id, problem, !!v.urgent]);
  await logAudit("ticket.opened", "unit", v.unit_id, { problem });
  touched();
  return { ok: true };
}
/** Close a fault report: its fix is written as a repair visit on the device. */
export async function closeTicket(id: string, v: { fix: string; tech?: string }): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const t = await queryOne<{ unit_id: string; ticket_no: number }>(`select unit_id, ticket_no from unit_tickets where id = $1 and status = 'open'`, [id]);
  if (!t) return { ok: false, error: "البلاغ مغلق" };
  await tx(async (c) => {
    await c.query(`update unit_tickets set status = 'done', closed = current_date, fix = $2, tech = $3 where id = $1`, [id, s(v.fix, 500) || null, s(v.tech, 80) || null]);
    await c.query(`insert into unit_visits (unit_id, kind, tech, note, ticket_id) values ($1,'repair',$2,$3,$4)`, [t.unit_id, s(v.tech, 80) || null, `T${t.ticket_no}: ${s(v.fix, 480)}`, id]);
  });
  await logAudit("ticket.closed", "unit", t.unit_id, { ticket: t.ticket_no });
  touched();
  return { ok: true };
}
