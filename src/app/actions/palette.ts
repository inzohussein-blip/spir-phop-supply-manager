"use server";

import { query } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { ensurePanel } from "@/lib/panel/schema";
import { canAccess } from "@/lib/permissions";

export interface Hit { label: string; href: string; hint: string }

/** Ctrl+K's live search: labs, items, invoices (by number), suppliers and purchase orders — only
 *  what the user's role may open. */
export async function paletteSearch(q: string): Promise<Hit[]> {
  const u = await getCurrentUser();
  const t = String(q ?? "").trim().replace(/^#|^PO-/i, "").slice(0, 60);
  if (!u || u.role === "rep" || t.length < 2) return [];
  await ensurePanel();
  const like = `%${t}%`;
  const num = /^\d+$/.test(t) ? Number(t) : -1;
  const [labs, items, sales, sups, pos] = await Promise.all([
    query<{ id: string; name: string; phone: string | null }>(`select id, name, phone from labs where name ilike $1 or phone ilike $1 order by name limit 6`, [like]),
    query<{ id: string; name: string; device: string | null; quantity: number }>(
      `select i.id, i.name, d.name as device, i.quantity from items i left join devices d on d.id = i.device_id where i.is_active and (i.name ilike $1 or d.name ilike $1) order by i.name limit 6`, [like]),
    query<{ id: string; sale_no: number; lab_name: string }>(`select id, sale_no, lab_name from sales where status <> 'deleted' and (sale_no = $1 or lab_name ilike $2) order by sale_no desc limit 5`, [num, like]),
    query<{ id: string; name: string }>(`select id, name from suppliers where name ilike $1 order by name limit 4`, [like]).catch(() => []),
    num > 0 ? query<{ id: string; po_no: number; supplier_name: string | null }>(`select id, po_no, supplier_name from purchase_orders where po_no = $1`, [num]).catch(() => []) : Promise.resolve([]),
  ]);
  const hits: Hit[] = [
    ...sales.map((s) => ({ label: `فاتورة #${s.sale_no} — ${s.lab_name}`, href: `/sales/${s.id}`, hint: "فاتورة" })),
    ...pos.map((p) => ({ label: `أمر شراء PO-${p.po_no}${p.supplier_name ? ` — ${p.supplier_name}` : ""}`, href: `/purchase-orders/${p.id}`, hint: "أمر شراء" })),
    ...labs.map((l) => ({ label: l.name, href: `/statement/${l.id}`, hint: `مختبر${l.phone ? ` · ${l.phone}` : ""}` })),
    ...items.map((i) => ({ label: `${i.name}${i.device ? ` (${i.device})` : ""}`, href: `/inventory?q=${encodeURIComponent(i.name)}`, hint: `مادة · الرصيد ${i.quantity}` })),
    ...sups.map((s) => ({ label: s.name, href: `/suppliers/${s.id}`, hint: "مورّد" })),
  ];
  return hits.filter((h) => canAccess(h.href.split("?")[0], u.role));
}
