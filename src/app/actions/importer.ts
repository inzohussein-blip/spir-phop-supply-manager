"use server";

import { revalidatePath } from "next/cache";
import { queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { ensurePanel } from "@/lib/panel/schema";

export type ImportKind = "items" | "labs";
export interface ImportRow { name: string; device?: string; price?: string; cost?: string; quantity?: string; discount?: string; min?: string; unit?: string; phone?: string; city?: string; address?: string; owner?: string; notes?: string }
type Res = { ok: boolean; added: number; updated: number; skipped: number; error?: string };

const num = (v: unknown) => { const x = Number(String(v ?? "").replace(/[,\s]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))); return Number.isFinite(x) ? x : NaN; };
const has = (v: unknown) => String(v ?? "").trim() !== "";
const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n) || null;

/**
 * Items or labs from a spreadsheet (after its preview): new names are added; one already there is
 * updated only when asked (items: price, cost, discount, level, unit — never the quantity, which
 * moves through receipts and stocktakes; labs: phone, city, address, owner). All or nothing.
 */
export async function importRows(kind: ImportKind, rows: ImportRow[], update: boolean): Promise<Res> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, added: 0, updated: 0, skipped: 0, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const list = (Array.isArray(rows) ? rows : []).slice(0, 3000).filter((r) => has(r?.name));
  if (!list.length) return { ok: false, added: 0, updated: 0, skipped: 0, error: "لا صفوف فيها اسم" };
  let added = 0, updated = 0, skipped = 0;
  try {
    await tx(async (c) => {
      for (const r of list) {
        const name = String(r.name).trim().slice(0, 160);
        if (kind === "labs") {
          const cur = (await c.query(`select id from labs where lower(name) = lower($1) limit 1`, [name])).rows[0];
          if (cur && !update) { skipped++; continue; }
          const vals = [txt(r.owner, 120), txt(r.phone, 40), txt(r.city, 80), txt(r.address, 200), txt(r.notes, 300)];
          if (cur) {
            await c.query(`update labs set owner_name = coalesce($2, owner_name), phone = coalesce($3, phone), city = coalesce($4, city), address = coalesce($5, address), notes = coalesce($6, notes) where id = $1`, [cur.id, ...vals]);
            updated++;
          } else { await c.query(`insert into labs (name, owner_name, phone, city, address, notes) values ($1,$2,$3,$4,$5,$6)`, [name, ...vals]); added++; }
          continue;
        }
        const devName = String(r.device ?? "").trim().slice(0, 120);
        const dev = devName ? String((await c.query(`insert into devices (name) values ($1) on conflict (name) do update set name = excluded.name returning id`, [devName])).rows[0].id) : null;
        const cur = (await c.query(`select id from items where lower(name) = lower($1) and device_id is not distinct from $2 limit 1`, [name, dev])).rows[0];
        if (cur && !update) { skipped++; continue; }
        const price = num(r.price), cost = num(r.cost), disc = num(r.discount), min = num(r.min), qty = num(r.quantity);
        if (cur) {
          await c.query(
            `update items set price = coalesce($2, price), cost = coalesce($3, cost), discount_pct = coalesce($4, discount_pct), min_qty = coalesce($5, min_qty), unit = coalesce($6, unit), is_active = true where id = $1`,
            [cur.id, has(r.price) && price >= 0 ? price : null, has(r.cost) && cost >= 0 ? cost : null, has(r.discount) && disc >= 0 && disc <= 100 ? disc : null,
              has(r.min) && min >= 0 ? Math.round(min) : null, txt(r.unit, 20)]);
          updated++;
        } else {
          const q = has(r.quantity) && qty > 0 ? Math.round(qty) : 0;
          const ins = await c.query(
            `insert into items (name, device_id, price, cost, discount_pct, min_qty, unit, quantity) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
            [name, dev, price >= 0 ? price : 0, cost >= 0 ? cost : 0, disc >= 0 && disc <= 100 ? disc : 0, has(r.min) && min >= 0 ? Math.round(min) : null, txt(r.unit, 20) ?? "قطعة", q]);
          if (q > 0) await c.query(`insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by) values ($1,$2,'in',$3,'رصيد افتتاحي (استيراد)',$4)`, [ins.rows[0].id, q, cost >= 0 ? cost : 0, u.id]);
          added++;
        }
      }
    });
  } catch {
    return { ok: false, added: 0, updated: 0, skipped: 0, error: "تعذّر الاستيراد — لم يُحفظ شيء (تحقّق من الأرقام في الملف)" };
  }
  await logAudit(`import.${kind}`, kind === "labs" ? "lab" : "item", null, { added, updated, skipped });
  for (const p of kind === "labs" ? ["/labs", "/pos"] : ["/inventory", "/pos", "/reorder", "/stock-value"]) revalidatePath(p);
  return { ok: true, added, updated, skipped };
}

/** What the preview needs: which names are already there. */
export async function existingNames(kind: ImportKind): Promise<string[]> {
  if (!(await requireRole("sales"))) return [];
  await ensurePanel();
  const r = await queryOne<{ names: string[] }>(kind === "labs"
    ? `select coalesce(array_agg(lower(name)), '{}') as names from labs`
    : `select coalesce(array_agg(lower(i.name) || '|' || lower(coalesce(d.name, ''))), '{}') as names from items i left join devices d on d.id = i.device_id`);
  return r?.names ?? [];
}
