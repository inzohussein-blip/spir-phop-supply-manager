"use client";

/**
 * «اللوحة العامة» beyond the day: the month so far against the same days of the month before, the
 * last 14 days, and a glance at the other stations on this device (purchases, staff, letters).
 * Reads only — nothing here writes a record.
 */

import { periodTotals } from "./analytics";
import { getLetters } from "./letters";
import { getPurchases, getSuppliers } from "@/lib/purchasing/store";
import { rosterCtx, dayStatus, type DayStatus } from "@/lib/roster/store";
import { addDays, readLS, todayYmd } from "@/lib/local/util";

const change = (now: number, before: number) => (before ? Math.round(((now - before) / Math.abs(before)) * 1000) / 10 : null);

/** The month so far (1st → today) against the same days of the month before. */
export function monthCompare(today = todayYmd()) {
  const from = `${today.slice(0, 8)}01`;
  const day = Number(today.slice(8, 10));
  const prevStart = addDays(from, -1).slice(0, 8) + "01";
  const prevLast = addDays(from, -1);
  const prevTo = prevStart.slice(0, 8) + String(Math.min(day, Number(prevLast.slice(8, 10)))).padStart(2, "0");
  const now = periodTotals(from, today);
  const before = periodTotals(prevStart, prevTo);
  return {
    from, to: today, prevFrom: prevStart, prevTo, now, before,
    change: { net: change(now.net, before.net), profit: change(now.profit, before.profit), invoices: change(now.invoices, before.invoices), kits: change(now.kits, before.kits) },
  };
}

/** Net sales (after returns) of each of the last `days` days, oldest first. */
export function dailyNet(days = 14, today = todayYmd()) {
  const out: { date: string; net: number; profit: number; invoices: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const t = periodTotals(d, d);
    out.push({ date: d, net: t.net, profit: t.profit, invoices: t.invoices });
  }
  return out;
}

/** «منظومة المشتريات»: unpaid purchases, orders not received yet, this month's purchases. */
export function purchasesGlance(today = todayYmd()) {
  const list = getPurchases();
  const month = today.slice(0, 7);
  const unpaid = list.filter((p) => !p.paid && !p.ordered); // owed once received
  const bySupplier = new Map<string, number>();
  for (const p of unpaid) {
    const name = p.supplierName || getSuppliers().find((s) => s.id === p.supplierId)?.name || "بلا مورّد";
    bySupplier.set(name, (bySupplier.get(name) ?? 0) + p.total);
  }
  return {
    used: list.length > 0,
    unpaid: { count: unpaid.length, total: unpaid.reduce((a, p) => a + p.total, 0) },
    ordered: list.filter((p) => p.ordered).length,
    month: { count: list.filter((p) => p.date.startsWith(month)).length, total: list.filter((p) => p.date.startsWith(month)).reduce((a, p) => a + p.total, 0) },
    owed: [...bySupplier.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 4),
  };
}

/** «محطة الكادر» today: how many are present, late, absent, on leave — only once staff were added. */
export function rosterToday(today = todayYmd()) {
  const staff = readLS<{ id: string; name: string; active?: boolean }[]>("roster.staff.v1", []).filter((s) => s.active !== false);
  if (!staff.length) return null;
  const ctx = rosterCtx();
  const count: Partial<Record<DayStatus, number>> = {};
  const absent: string[] = [];
  for (const s of staff) {
    const r = dayStatus(s.id, today, ctx);
    count[r.status] = (count[r.status] ?? 0) + 1;
    if (r.status === "absent" || r.status === "pending") absent.push(s.name);
  }
  return { total: staff.length, count, absent: absent.slice(0, 6) };
}

/** «كتب التخويل»: this month's letters and the latest ones. */
export function lettersGlance(today = todayYmd()) {
  const all = getLetters();
  const month = all.filter((l) => l.letter_date.startsWith(today.slice(0, 7)));
  return {
    used: all.length > 0,
    month: month.length,
    cancelled: month.filter((l) => l.status === "cancelled").length,
    latest: all.slice(0, 4).map((l) => ({ id: l.id, no: l.letter_no, date: l.letter_date, to: l.authorized_name || l.recipient, cancelled: l.status === "cancelled" })),
  };
}
