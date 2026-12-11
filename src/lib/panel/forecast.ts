import "server-only";
import { query } from "@/lib/db";

/**
 * «توقّع حاجة المختبرات» in the admin panel (as in the sales station): from a lab's past invoices of
 * an item, how many days usually pass between two purchases (the median, so one odd order barely
 * moves it) and how much it usually takes. The next purchase is expected that many days after the
 * last one; a lab past twice its usual gap has lapsed — it may be buying elsewhere.
 */
export interface Need {
  lab_id: string; lab_name: string; phone: string | null; item_id: string; item_name: string;
  orders: number; last: string; every: number; usual: number; next: string; days: number;
}

const DAY = 86_400_000;
const at = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);

export async function forecastAll(today: string, minOrders = 2): Promise<Need[]> {
  const rows = await query<{ lab_id: string; lab_name: string; phone: string | null; item_id: string; item_name: string; d: string; qty: number }>(
    `select s.lab_id, l.name as lab_name, l.phone, si.item_id, i.name as item_name, s.sale_date as d, sum(si.qty)::int as qty
       from sales s join sale_items si on si.sale_id = s.id join labs l on l.id = s.lab_id join items i on i.id = si.item_id
      where s.status = 'done' and s.sale_date <= $1 and si.qty > 0 and i.is_active and coalesce(l.is_active, true)
      group by 1, 2, 3, 4, 5, 6 order by 6`, [today]);
  const by = new Map<string, { first: (typeof rows)[number]; days: { d: string; qty: number }[] }>();
  for (const r of rows) {
    const k = `${r.lab_id}\n${r.item_id}`;
    const g = by.get(k) ?? { first: r, days: [] };
    g.days.push({ d: String(r.d).slice(0, 10), qty: r.qty });
    by.set(k, g);
  }
  const now = at(today);
  const out: Need[] = [];
  for (const { first, days } of by.values()) {
    if (days.length < Math.max(2, minOrders)) continue;
    const gaps = days.slice(1).map((x, i) => Math.round((at(x.d) - at(days[i].d)) / DAY)).sort((a, b) => a - b);
    const every = Math.max(1, gaps[Math.floor((gaps.length - 1) / 2)]);
    const last = days.at(-1)!.d;
    const next = ymd(at(last) + every * DAY);
    out.push({
      lab_id: first.lab_id, lab_name: first.lab_name, phone: first.phone, item_id: first.item_id, item_name: first.item_name,
      orders: days.length, last, every, usual: Math.round(days.reduce((a, x) => a + x.qty, 0) / days.length), next, days: Math.round((at(next) - now) / DAY),
    });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next) || a.lab_name.localeCompare(b.lab_name, "ar"));
}

/** Due within `window` days (or due already, not yet past twice the usual gap), and the lapsed. */
export async function forecast(today: string, window = 7, minOrders = 2) {
  const all = await forecastAll(today, minOrders);
  return { soon: all.filter((n) => n.days <= window && n.days >= -n.every), lapsed: all.filter((n) => n.days < -n.every), all };
}
