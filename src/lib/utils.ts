import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Currency label used across the app (Iraqi Dinar). */
export const CURRENCY = "د.ع";

/** Dates in one numeric form, with Latin digits and months as numbers: 2026-09-30, and
 *  2026-09-30 14:05 (kept left-to-right inside Arabic text). */
const pad2 = (n: number) => String(n).padStart(2, "0");
export function fmtDate(v: number | string | Date | null | undefined): string {
  if (v == null || v === "") return "";
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? "" : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function fmtDateTime(v: number | string | Date | null | undefined): string {
  if (v == null || v === "") return "";
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? "" : `\u2066${fmtDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}\u2069`;
}

/** Format a number for the financial views. The Iraqi Dinar is used in whole
 *  units (no fils in practice), so amounts are grouped with no decimals.
 *  Uses Latin numerals (1,2,3) rather than Arabic-Indic. */
export function money(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString("ar-IQ-u-nu-latn", { maximumFractionDigits: 0 });
}

/** Format a plain count / percentage with up to 2 decimals. */
export function num(n: number | string | null | undefined): string {
  const v = Number(n ?? 0);
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** yyyy-mm-dd for today in Baghdad time (the date a sale is filed under). */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" }).format(new Date());
}

/** A date input value, or `fallback` when it is not a valid yyyy-mm-dd. */
export function isoDate(v: unknown, fallback = ""): string {
  const s = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}
