import { Card, PageHeader } from "@/components/ui/primitives";
import { field } from "@/components/ui/Modal";
import { query } from "@/lib/db";
import { ensurePanel } from "@/lib/panel/schema";
import { LabPriceCells, PromoForm, PromoRowTools } from "@/components/panel/SalesExtras";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** «الأسعار الخاصة والعروض»: a lab's own prices (used on the point of sale when the lab is chosen)
 *  and promotions (buy N, get M free — added as a free line automatically). */
export default async function PricingPage({ searchParams }: { searchParams: Promise<{ lab?: string }> }) {
  const { lab = "" } = await searchParams;
  await ensurePanel();
  const labs = await query<{ id: string; name: string }>(`select id, name from labs where is_active order by name`);
  const items = await query<{ id: string; name: string; device_name: string | null; price: number; discount_pct: number; lp: number | null; lpct: number | null }>(
    `select i.id, i.name, d.name as device_name, i.price::float, i.discount_pct::float, lp.price::float as lp, lp.discount_pct::float as lpct
       from items i left join devices d on d.id = i.device_id left join lab_prices lp on lp.item_id = i.id and lp.lab_id::text = $1
      where i.is_active order by d.name nulls last, i.name`, [lab]);
  const devices = await query<{ id: string; name: string }>(`select id, name from devices order by name`);
  const promos = await query<{ id: string; name: string; target: string; buy: number; free: number; date_from: string | null; date_to: string | null; active: boolean }>(
    `select p.id, p.name, coalesce(i.name, 'كل مواد ' || d.name) as target, p.buy, p.free, p.date_from, p.date_to, p.active
       from promos p left join items i on i.id = p.item_id left join devices d on d.id = p.device_id order by p.created_at desc`);
  return (
    <div>
      <PageHeader title="الأسعار الخاصة والعروض" subtitle="سعر وخصم خاص لكل مختبر يظهران تلقائياً في محطة البيع، وعروض «اشترِ واحصل على مجاني»" />
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted">المختبر
            <select name="lab" defaultValue={lab} aria-label="المختبر" className={`mt-1 ${field} w-72`}>
              <option value="">اختر مختبراً…</option>{labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <button className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white">عرض</button>
        </form>
        {lab && (
          <div className="data-table mt-3 overflow-x-auto">
            <table className="text-sm" data-testid="lab-prices">
              <thead><tr><th>المادة</th><th>سعر القائمة</th><th>السعر الخاص</th><th>الخصم الخاص %</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} data-item={i.name}>
                    <td>{i.name}<div className="text-xs text-muted">{i.device_name ?? ""}</div></td>
                    <td className="tabular-nums">{money(i.price)}{i.discount_pct ? ` −${i.discount_pct}%` : ""}</td>
                    <LabPriceCells key={`${lab}-${i.id}`} labId={lab} itemId={i.id} name={i.name} price={i.lp} pct={i.lpct} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card>
        <div className="mb-3 font-semibold">العروض</div>
        <PromoForm targets={[...items.map((i) => ({ value: `item:${i.id}`, label: i.name })), ...devices.map((d) => ({ value: `device:${d.id}`, label: `كل مواد ${d.name}` }))]} />
        <ul className="mt-3 flex flex-col gap-1.5 text-sm" data-testid="promo-list">
          {promos.length === 0 && <li className="text-muted">لا عروض</li>}
          {promos.map((p) => (
            <li key={p.id} className={`flex flex-wrap items-center gap-3 rounded-lg px-3 py-1.5 ${p.active ? "bg-canvas" : "opacity-60"}`}>
              <b>{p.buy} + {p.free}</b><span className="flex-1">{p.target}</span>
              <span className="text-xs text-muted">{p.date_from || p.date_to ? `${p.date_from ?? "…"} → ${p.date_to ?? "…"}` : "دائماً"}</span>
              <PromoRowTools id={p.id} active={p.active} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
