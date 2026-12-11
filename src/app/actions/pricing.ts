"use server";

import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";

/** A lab's own price and/or discount for an item (both empty: back to the list price). */
export async function setLabPrice(labId: string, itemId: string, v: { price?: number | null; discount_pct?: number | null }): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  const price = v.price == null || String(v.price) === "" ? null : Math.max(0, Number(v.price) || 0);
  const pct = v.discount_pct == null || String(v.discount_pct) === "" ? null : Math.min(100, Math.max(0, Number(v.discount_pct) || 0));
  if (price == null && pct == null) await query(`delete from lab_prices where lab_id = $1 and item_id = $2`, [labId, itemId]);
  else await query(`insert into lab_prices (lab_id, item_id, price, discount_pct) values ($1,$2,$3,$4)
    on conflict (lab_id, item_id) do update set price = excluded.price, discount_pct = excluded.discount_pct`, [labId, itemId, price, pct]);
  await logAudit("price.lab", "lab", labId, { item: itemId, price, pct });
  revalidatePath("/pricing");
  return { ok: true };
}

export async function savePromo(v: { name: string; target: string; buy: number; free: number; from?: string; to?: string }): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const [kind, id] = String(v.target ?? "").split(":");
  const buy = Math.round(Number(v.buy) || 0), free = Math.round(Number(v.free) || 0);
  if (!id || (kind !== "item" && kind !== "device")) return { ok: false, error: "اختر المادة أو الجهاز" };
  if (buy < 1 || free < 1) return { ok: false, error: "أدخل الكميتين" };
  await query(`insert into promos (name, item_id, device_id, buy, free, date_from, date_to) values ($1,$2,$3,$4,$5,$6,$7)`,
    [String(v.name ?? "").trim().slice(0, 80) || `${buy} + ${free}`, kind === "item" ? id : null, kind === "device" ? id : null, buy, free, isoDate(v.from) || null, isoDate(v.to) || null]);
  await logAudit("promo.created", "promo", null, v);
  revalidatePath("/pricing");
  return { ok: true };
}
export async function togglePromo(id: string, active: boolean): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`update promos set active = $2 where id = $1`, [id, active]);
  revalidatePath("/pricing");
  return { ok: true };
}
export async function deletePromo(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`delete from promos where id = $1`, [id]);
  revalidatePath("/pricing");
  return { ok: true };
}
