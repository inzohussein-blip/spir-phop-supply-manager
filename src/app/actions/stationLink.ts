"use server";

import { revalidatePath } from "next/cache";
import { tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";

/** What a local sales station's file holds that the panel takes (read from the file in the browser). */
export interface StationData {
  labs: { id: string; name: string; owner_name?: string; phone?: string; city?: string; address?: string; notes?: string }[];
  devices: { id: string; name: string; kind?: string }[];
  items: { id: string; name: string; deviceId?: string; price: number; discount_pct: number; cost: number; unit?: string; min_qty?: number }[];
  sales: { id: string; sale_no: number; sale_ref?: string; sale_date: string; lab_id: string; lab_name: string; gross_total: number; discount_total: number; free_value: number; net_total: number; cost_total: number;
    status: string; notes: string | null; rep?: string | null; pay?: string; due_date?: string; deleted_at?: number;
    lines: { item_id: string; item_name: string; device_name: string | null; device_kind: string | null; qty: number; unit_price: number; discount_pct: number; is_free: boolean; line_gross: number; line_discount: number; line_total: number; unit_cost: number }[] }[];
  payments: { id: string; lab_id: string; lab_name: string; date: string; amount: number; method: string; note: string | null; sale_id?: string }[];
}
type Res = { ok: boolean; error?: string; labs?: number; items?: number; sales?: number; payments?: number; skipped?: number };
const s = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;
const money = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));

/**
 * A local sales station brought into the panel (its backup or sync file): its labs and items that
 * the panel lacks, and its invoices and receipts — each once (an invoice remembers the station's
 * id), as history: the panel's own stock is not moved by them.
 */
export async function importStation(d: StationData, opts: { labs: boolean; items: boolean; sales: boolean }): Promise<Res> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "للمدير فقط" };
  await ensurePanel();
  const labsIn = (Array.isArray(d?.labs) ? d.labs : []).slice(0, 5000);
  const devs = new Map((Array.isArray(d?.devices) ? d.devices : []).map((x) => [x.id, x]));
  const itemsIn = (Array.isArray(d?.items) ? d.items : []).slice(0, 10000);
  const salesIn = (Array.isArray(d?.sales) ? d.sales : []).filter((x) => x && x.status === "done" && !x.deleted_at && Array.isArray(x.lines)).slice(0, 20000);
  const paysIn = (Array.isArray(d?.payments) ? d.payments : []).slice(0, 20000);
  let labs = 0, items = 0, sales = 0, payments = 0, skipped = 0;
  try {
    await tx(async (c) => {
      const labId = new Map<string, string>(); // station lab id → panel lab id
      const findLab = async (name: string, src?: StationData["labs"][number]) => {
        const nm = String(name ?? "").trim().slice(0, 120);
        if (!nm) return null;
        const cur = (await c.query(`select id from labs where lower(name) = lower($1) limit 1`, [nm])).rows[0];
        if (cur) return String(cur.id);
        if (!opts.labs && !opts.sales) return null;
        const r = await c.query(`insert into labs (name, owner_name, phone, city, address, notes) values ($1,$2,$3,$4,$5,$6) returning id`,
          [nm, s(src?.owner_name, 120), s(src?.phone, 40), s(src?.city, 80), s(src?.address, 200), s(src?.notes, 500)]);
        labs++;
        return String(r.rows[0].id);
      };
      if (opts.labs) for (const l of labsIn) { const id = await findLab(l.name, l); if (id) labId.set(l.id, id); }
      if (opts.items) for (const it of itemsIn) {
        const nm = String(it.name ?? "").trim().slice(0, 160);
        if (!nm) continue;
        const dn = String(devs.get(it.deviceId ?? "")?.name ?? "").trim().slice(0, 120);
        const dev = dn ? String((await c.query(`insert into devices (name, kind) values ($1,$2) on conflict (name) do update set name = excluded.name returning id`, [dn, s(devs.get(it.deviceId ?? "")?.kind, 80)])).rows[0].id) : null;
        const cur = (await c.query(`select 1 from items where lower(name) = lower($1) and device_id is not distinct from $2`, [nm, dev])).rows[0];
        if (cur) continue;
        await c.query(`insert into items (name, device_id, price, discount_pct, cost, unit, min_qty, quantity) values ($1,$2,$3,$4,$5,$6,$7,0)`,
          [nm, dev, money(it.price), Math.min(100, Math.max(0, Number(it.discount_pct) || 0)), money(it.cost), s(it.unit, 20) ?? "قطعة", it.min_qty == null ? null : Math.max(0, Math.round(Number(it.min_qty)))]);
        items++;
      }
      if (opts.sales) {
        const labsById = new Map(labsIn.map((l) => [l.id, l]));
        const saleId = new Map<string, string>();
        for (const x of salesIn) {
          const ref = `station:${x.id}`;
          const had = (await c.query(`select id from sales where ext_ref = $1`, [ref])).rows[0];
          if (had) { saleId.set(x.id, String(had.id)); skipped++; continue; }
          const lab = labId.get(x.lab_id) ?? await findLab(x.lab_name, labsById.get(x.lab_id));
          if (lab) labId.set(x.lab_id, lab);
          const date = isoDate(x.sale_date, today());
          const pay = x.pay === "credit" ? "credit" : "cash";
          const r = await c.query(
            `insert into sales (lab_id, lab_name, sale_date, gross_total, discount_total, free_value, net_total, cost_total, notes, created_by, pay, due_date, rep, ext_ref)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
            [lab, String(x.lab_name ?? "").slice(0, 120) || "—", date, money(x.gross_total), money(x.discount_total), money(x.free_value), money(x.net_total), money(x.cost_total),
              [`من محطة البيع ${x.sale_ref ?? x.sale_no}`, s(x.notes, 400)].filter(Boolean).join(" — "), u.id, pay, pay === "credit" ? isoDate(x.due_date) || null : null, s(x.rep, 80), ref]);
          const sid = String(r.rows[0].id);
          saleId.set(x.id, sid);
          for (const l of x.lines.slice(0, 500)) {
            const item = (await c.query(`select i.id from items i left join devices d on d.id = i.device_id where lower(i.name) = lower($1) and coalesce(lower(d.name), '') = lower($2) limit 1`, [String(l.item_name ?? ""), String(l.device_name ?? "")])).rows[0];
            await c.query(
              `insert into sale_items (sale_id, item_id, item_name, device_name, device_kind, qty, unit_price, discount_pct, is_free, line_gross, line_discount, line_total, unit_cost)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
              [sid, item?.id ?? null, String(l.item_name ?? "—").slice(0, 160), s(l.device_name, 120), s(l.device_kind, 80), Math.max(1, Math.round(Number(l.qty) || 1)), money(l.unit_price),
                Math.min(100, Math.max(0, Number(l.discount_pct) || 0)), !!l.is_free, money(l.line_gross), money(l.line_discount), money(l.line_total), money(l.unit_cost)]);
          }
          sales++;
        }
        for (const p of paysIn) {
          const ref = `station:${p.id}`;
          if ((await c.query(`select 1 from payments where ext_ref = $1`, [ref])).rows[0]) { skipped++; continue; }
          const lab = labId.get(p.lab_id) ?? await findLab(p.lab_name, labsById.get(p.lab_id));
          if (!lab || !(Number(p.amount) > 0)) continue;
          await c.query(`insert into payments (lab_id, lab_name, pay_date, amount, method, note, sale_id, created_by, ext_ref) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [lab, String(p.lab_name ?? "").slice(0, 120) || "—", isoDate(p.date, today()), money(p.amount), ["cash", "transfer", "cheque"].includes(p.method) ? p.method : "cash",
              [`من محطة البيع`, s(p.note, 200)].filter(Boolean).join(" — "), p.sale_id ? saleId.get(p.sale_id) ?? null : null, u.id, ref]);
          payments++;
        }
      }
    });
  } catch (e) {
    return { ok: false, error: `تعذّر الإدخال — لم يُحفظ شيء (${e instanceof Error ? e.message.slice(0, 80) : ""})` };
  }
  await logAudit("station.imported", "settings", null, { labs, items, sales, payments, skipped });
  for (const p of ["/labs", "/inventory", "/sales", "/debts", "/", "/today"]) revalidatePath(p);
  return { ok: true, labs, items, sales, payments, skipped };
}
