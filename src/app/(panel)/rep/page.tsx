import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { getCurrentUser } from "@/lib/auth/current-user";
import { query } from "@/lib/db";
import { today } from "@/lib/utils";
import { RepOrder } from "@/components/panel/RepOrder";

export const dynamic = "force-dynamic";

/** «طلب مندوب» in the admin panel: a phone page for a rep to take a lab's order; it arrives as an
 *  open quotation («عروض الأسعار») marked as the rep's, turned into an invoice from the point of sale. */
export default async function RepPage({ searchParams }: { searchParams: Promise<{ lab?: string; item?: string; qty?: string }> }) {
  await ensurePanel();
  const sp = await searchParams;
  const user = await getCurrentUser();
  // The «مندوب» role: its own name on each order, and only its own orders in the list.
  const asRep = user?.role === "rep";
  const me = user?.full_name || user?.username || "";
  const [prefs, labs, items, special, mine] = await Promise.all([
    getPanelPrefs(),
    query<{ id: string; name: string }>(`select id, name from labs where coalesce(is_active, true) order by name`),
    query<{ id: string; name: string; device: string | null; price: number; discount_pct: number; quantity: number }>(
      `select i.id, i.name, d.name as device, i.price::float, coalesce(i.discount_pct, 0)::float as discount_pct, i.quantity from items i left join devices d on d.id = i.device_id where i.is_active order by d.name nulls last, i.name`),
    query<{ lab_id: string; item_id: string; price: number | null; discount_pct: number | null }>(`select lab_id, item_id, price::float, discount_pct::float from lab_prices`),
    query<{ id: string; quote_no: number; lab_name: string; net_total: number; status: string; rep: string | null }>(
      `select id, quote_no, lab_name, net_total::float, status, rep from quotes where origin = 'rep' and quote_date = $1 and (not $2 or created_by = $3) order by created_at desc limit 30`, [today(), asRep, user?.id ?? null]),
  ]);
  const start = sp.lab && labs.some((l) => l.id === sp.lab) ? { lab: sp.lab, item: sp.item ?? "", qty: Math.max(1, Math.round(Number(sp.qty) || 1)) } : null;
  return (
    <RepOrder
      me={me}
      asRep={asRep}
      reps={asRep ? [] : prefs.reps}
      labs={labs}
      items={items}
      special={special}
      mine={mine}
      start={start}
    />
  );
}
