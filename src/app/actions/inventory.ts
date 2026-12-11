"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne, tx } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { recordEdit, snapshot } from "@/lib/panel/history";
import { getPanelPrefs } from "@/lib/panel/prefs";

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const n = (f: FormData, k: string) => {
  const v = Number(String(f.get(k) ?? "").replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};

function refresh() {
  revalidatePath("/inventory");
  revalidatePath("/pos");
}

/** The device with this name — created when it is new. */
async function deviceId(name: string): Promise<string | null> {
  if (!name) return null;
  const row = await queryOne<{ id: string }>(
    `insert into devices (name) values ($1)
     on conflict (name) do update set name = excluded.name
     returning id`,
    [name]
  );
  return row?.id ?? null;
}

/**
 * One row of the inventory entry matrix: item name, device, list price,
 * discount %, notes (+ cost and opening quantity). Updates when `id` is sent.
 */
export async function saveItem(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  const id = t(formData, "id", 40);
  const name = t(formData, "name", 160);
  if (!name) return { ok: false, error: "اسم المادة مطلوب" };
  const price = Math.max(0, n(formData, "price"));
  const discount = Math.min(100, Math.max(0, n(formData, "discount_pct")));
  const cost = Math.max(0, n(formData, "cost"));
  const unit = t(formData, "unit", 20) || "كت";
  const notes = t(formData, "notes", 300) || null;
  // Selling below cost (after the discount) is refused when Settings say so.
  const net = Math.round(price - (price * discount) / 100);
  if (price > 0 && cost > 0 && net < cost && (await getPanelPrefs()).belowCostPolicy === "block")
    return { ok: false, error: `سعر البيع بعد الخصم (${net}) أقل من الكلفة (${cost}) — ممنوع حسب الإعدادات` };
  const dev = await deviceId(t(formData, "device", 120));
  // unique (name, device_id) lets the same name in twice with no device (nulls differ): checked here.
  if (!dev && (await queryOne(`select 1 from items where device_id is null and name = $1 and id::text <> $2`, [name, id || ""])))
    return { ok: false, error: "هذه المادة موجودة لنفس الجهاز" };
  try {
    if (id) {
      const before = await snapshot("item", id).catch(() => null);
      await query(
        `update items set name=$1, device_id=$2, price=$3, discount_pct=$4, cost=$5, unit=$6, notes=$7 where id=$8`,
        [name, dev, price, discount, cost, unit, notes, id]
      );
      await recordEdit("item", id, before, u.id).catch(() => undefined);
      await logAudit("item.updated", "item", id, { name, price, discount });
    } else {
      const qty = Math.max(0, Math.round(n(formData, "quantity")));
      await tx(async (c) => {
        const r = await c.query(
          `insert into items (name, device_id, price, discount_pct, cost, unit, notes, quantity)
           values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
          [name, dev, price, discount, cost, unit, notes, qty]
        );
        if (qty > 0) {
          await c.query(
            `insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by) values ($1,$2,'in',$3,'رصيد افتتاحي',$4)`,
            [r.rows[0].id, qty, cost, u.id]
          );
        }
      });
      await logAudit("item.created", "item", null, { name, price, discount });
    }
  } catch (e) {
    // Only a unique clash means the item exists; anything else is reported as a save failure.
    if ((e as { code?: string })?.code === "23505") return { ok: false, error: "هذه المادة موجودة لنفس الجهاز" };
    return { ok: false, error: "تعذّر حفظ المادة" };
  }
  refresh();
  return { ok: true };
}

/** A stock entry: `qty` more of an item came in (optionally at a new cost). */
export async function addStock(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  const id = t(formData, "item_id", 40);
  const qty = Math.round(n(formData, "qty"));
  const kind = formData.get("kind") === "adjust" ? "adjust" : "in";
  if (!id || !qty || (kind === "in" && qty < 0)) return { ok: false, error: "أدخل كمية صحيحة" };
  const costRaw = String(formData.get("unit_cost") ?? "").trim();
  const cost = costRaw ? Math.max(0, n(formData, "unit_cost")) : null;
  const note = t(formData, "note", 200) || null;
  await tx(async (c) => {
    await c.query(`update items set quantity = quantity + $1 ${cost !== null ? ", cost = $3" : ""} where id = $2`,
      cost !== null ? [qty, id, cost] : [qty, id]);
    await c.query(
      `insert into stock_movements (item_id, qty, kind, unit_cost, note, created_by) values ($1,$2,$3,$4,$5,$6)`,
      [id, qty, kind, cost, note, u.id]
    );
  });
  await logAudit("stock." + kind, "item", id, { qty, cost });
  refresh();
  return { ok: true };
}

export async function setItemActive(id: string, active: boolean): Promise<void> {
  if (!(await requireRole("sales"))) return;
  await query(`update items set is_active = $1 where id = $2`, [active, id]);
  refresh();
}

/** Delete an item that was never sold; a sold item is hidden instead (its invoices keep it). */
export async function deleteItem(id: string): Promise<{ ok: boolean; hidden?: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  const sold = await queryOne<{ n: number }>(`select count(*)::int as n from sale_items where item_id = $1`, [id]);
  if (sold && sold.n > 0) {
    await query(`update items set is_active = false where id = $1`, [id]);
    refresh();
    return { ok: true, hidden: true };
  }
  await query(`delete from items where id = $1`, [id]);
  refresh();
  return { ok: true };
}
