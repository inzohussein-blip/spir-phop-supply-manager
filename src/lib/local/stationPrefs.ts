"use client";

/**
 * Each small station's own settings (its «الإعدادات» page), kept with its data under its own
 * prefix: the accounts report («accounts.prefs.v1») and the statistics («stats.prefs.v1»).
 */
import { readLS, writeLS } from "@/lib/local/util";
import type { Range } from "@/lib/supply/ranges";

const RANGE_IDS: Range[] = ["month", "30", "year", "all"];
const range = (v: unknown, d: Range): Range => (RANGE_IDS.includes(v as Range) ? (v as Range) : d);

export interface AccountsPrefs {
  /** The period the report opens with. */
  period: Range;
  /** The report's own title ("" → the sales station's report title). */
  title: string;
  /** Cost and profit on the report (off: a version to send to a lab). */
  showProfit: boolean;
  /** The «by lab» table and the invoice details. */
  showByLab: boolean;
  showDetails: boolean;
}
const ACC = "accounts.prefs.v1";
export function getAccountsPrefs(): AccountsPrefs {
  const p = readLS<Partial<AccountsPrefs>>(ACC, {});
  return { period: range(p.period, "month"), title: typeof p.title === "string" ? p.title : "", showProfit: p.showProfit !== false, showByLab: p.showByLab !== false, showDetails: p.showDetails !== false };
}
export function saveAccountsPrefs(v: Partial<AccountsPrefs>) {
  const c = { ...getAccountsPrefs(), ...v };
  writeLS(ACC, { period: range(c.period, "month"), title: String(c.title ?? "").trim().slice(0, 120), showProfit: !!c.showProfit, showByLab: !!c.showByLab, showDetails: !!c.showDetails });
}

export interface StatsPrefs {
  /** The period the statistics open with. */
  period: Range;
  /** A lab whose last purchase is older than this many days is marked «منقطع». */
  lapseDays: number;
  /** Labs switched off in the sales station are left out of the labs page. */
  hideInactive: boolean;
}
const ST = "stats.prefs.v1";
export function getStatsPrefs(): StatsPrefs {
  const p = readLS<Partial<StatsPrefs>>(ST, {});
  const d = Math.round(Number(p.lapseDays));
  return { period: range(p.period, "month"), lapseDays: Number.isFinite(d) && d >= 0 ? Math.min(d, 3650) : 60, hideInactive: p.hideInactive === true };
}
export function saveStatsPrefs(v: Partial<StatsPrefs>) {
  const c = { ...getStatsPrefs(), ...v };
  const d = Math.round(Number(c.lapseDays));
  writeLS(ST, { period: range(c.period, "month"), lapseDays: Number.isFinite(d) && d >= 0 ? Math.min(d, 3650) : 60, hideInactive: !!c.hideInactive });
}
