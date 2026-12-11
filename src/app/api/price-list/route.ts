import { requireRole } from "@/lib/auth/guard";
import { query } from "@/lib/db";
import { labCodeId } from "@/lib/db/lab";
import { ensurePanel } from "@/lib/panel/schema";
import { today } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «قائمة الأسعار للمحطات»: the panel's items and prices as a file the local sales stations bring in
 *  (station Settings → «قائمة أسعار من لوحة الإدارة»). */
export async function GET() {
  if (!(await requireRole("sales"))) return Response.json({ ok: false, error: "لا تملك الصلاحية" }, { status: 403 });
  await ensurePanel();
  const items = await query<{ name: string; device: string | null; kind: string | null; price: number; discount_pct: number; cost: number; unit: string; min_qty: number | null }>(
    `select i.name, d.name as device, d.kind, i.price::float, i.discount_pct::float, i.cost::float, i.unit, i.min_qty from items i left join devices d on d.id = i.device_id where i.is_active order by d.name nulls last, i.name`);
  const body = { app: "spir-price-list", version: 1, at: Date.now(), company: (await labCodeId()) ?? "", items };
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="spir-prices-${today()}.json"`, "cache-control": "no-store" },
  });
}
