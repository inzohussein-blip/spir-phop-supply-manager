"use client";

/**
 * When will each lab need an item again? («توقّع حاجة المختبرات»). From a lab's past invoices of
 * an item: how many days usually pass between two purchases, and how much it usually takes. The
 * next purchase is expected that many days after the last one. Labs past twice their usual gap
 * are listed apart («انقطع عن الشراء») — they may be buying elsewhere.
 */

import { daysUntil, addDays, todayYmd } from "@/lib/local/util";
import { getSales, getLabs, getItems } from "./store";

export interface Need {
  lab_id: string; lab_name: string; phone?: string; item_id: string; item_name: string;
  orders: number; last: string; every: number; usual: number; next: string; days: number;
}

/** Every lab / item bought at least `minOrders` times on different days. */
export function forecastAll(minOrders = 2, today = todayYmd()): Need[] {
  const labs = new Map(getLabs().map((l) => [l.id, l]));
  const items = new Map(getItems().map((i) => [i.id, i]));
  const by = new Map<string, { lab_id: string; lab_name: string; item_id: string; item_name: string; days: Map<string, number> }>();
  for (const s of getSales()) {
    if (s.status !== "done" || s.sale_date > today) continue;
    for (const l of s.lines) {
      if (l.qty <= 0) continue;
      const k = `${s.lab_id}\n${l.item_id}`;
      const g = by.get(k) ?? { lab_id: s.lab_id, lab_name: s.lab_name, item_id: l.item_id, item_name: l.item_name, days: new Map() };
      g.days.set(s.sale_date, (g.days.get(s.sale_date) ?? 0) + l.qty);
      by.set(k, g);
    }
  }
  const out: Need[] = [];
  for (const g of by.values()) {
    if (!items.get(g.item_id)?.is_active || labs.get(g.lab_id)?.is_active === false) continue;
    const dates = [...g.days.keys()].sort();
    if (dates.length < Math.max(2, minOrders)) continue;
    const gaps = dates.slice(1).map((d, i) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${dates[i]}T00:00:00`).getTime()) / 86_400_000));
    // The median gap: one unusual order does not move the forecast much.
    const sorted = [...gaps].sort((a, b) => a - b);
    const every = Math.max(1, sorted[Math.floor((sorted.length - 1) / 2)]);
    const qtys = dates.map((d) => g.days.get(d)!);
    const last = dates.at(-1)!;
    const next = addDays(last, every);
    out.push({
      lab_id: g.lab_id, lab_name: labs.get(g.lab_id)?.name ?? g.lab_name, phone: labs.get(g.lab_id)?.phone, item_id: g.item_id, item_name: items.get(g.item_id)?.name ?? g.item_name,
      orders: dates.length, last, every, usual: Math.round(qtys.reduce((a, b) => a + b, 0) / qtys.length), next, days: daysUntil(next),
    });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next) || a.lab_name.localeCompare(b.lab_name, "ar"));
}

/** Due within `window` days (or already due, but not yet past twice the usual gap), and the lapsed. */
export function forecast(window = 7, minOrders = 2) {
  const all = forecastAll(minOrders);
  return {
    soon: all.filter((n) => n.days <= window && n.days >= -n.every),
    lapsed: all.filter((n) => n.days < -n.every),
    all,
  };
}
