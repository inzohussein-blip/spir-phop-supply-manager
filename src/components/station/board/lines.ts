/**
 * The sales board's lines and form, apart from the screen (station/page.tsx): a line's discount,
 * the lines as the store takes them and back, the drafts put aside, and small date helpers.
 */
import { readLS } from "@/lib/local/util";
import type { Sale } from "@/lib/supply/store";
import type { SaleLineInput } from "@/lib/supply/types";

/** One chosen item on the board: paid quantity, price, discount and free quantity. */
export interface Line {
  qty: number; price: number; pct: number; free: number; note: string;
  /** Where the price came from: the list, the lab's own price, or typed here (kept as typed). */
  src?: "list" | "lab" | "manual";
  /** The free quantity follows the item's promotion until it is typed here. */
  freeAuto?: boolean;
  /** A batch chosen by hand (taken from first); none: first expiring first. */
  lot?: string;
  /** The line's discount as an amount off the line («مبلغ», `amt`), a percentage (`pct`), or the
   *  price after it typed per unit («صافي», `nu`) — the discount worked out from it. */
  dk?: "amount" | "pct" | "net";
  amt?: number;
  nu?: number;
  /** Typed in cartons (the item's pieces per carton); the quantity is always kept in pieces. */
  pk?: boolean;
}

export const lineGross = (l: Line) => Math.round(l.qty * l.price);
export const lineDisc = (l: Line) =>
  l.dk === "net" ? Math.min(lineGross(l), Math.max(0, lineGross(l) - Math.round(l.qty * (l.nu ?? l.price))))
    : l.dk === "amount" ? Math.min(lineGross(l), Math.max(0, Math.round(l.amt ?? 0))) : Math.round((lineGross(l) * l.pct) / 100);
/** The line's discount as a share of it (for the preview and the margin). */
export const linePct = (l: Line) => (l.dk === "amount" || l.dk === "net" ? (lineGross(l) ? Math.round((lineDisc(l) / lineGross(l)) * 10000) / 100 : 0) : l.pct);

/** Serialized form, to detect unsaved changes. */
export type Form = { lab: string; phone: string; city: string; rep: string; date: string; notes: string; pay: "cash" | "credit"; due: string; paidNow: string; mode: "invoice" | "quote" };
export const snap = (f: Form, lines: Map<string, Line>) =>
  JSON.stringify([f.lab.trim(), f.phone.trim(), f.city.trim(), f.rep, f.date, f.notes.trim(), f.pay, f.due, f.paidNow, f.mode,
    [...lines].map(([k, l]) => [k, l.qty, l.price, l.pct, l.dk ?? "", l.dk === "net" ? lineDisc(l) : l.amt ?? 0, l.free, l.note]).sort(([a], [b]) => String(a).localeCompare(String(b)))]);
/** Invoices put aside on this computer («تعليق الفاتورة»), to serve another lab meanwhile. */
export interface Draft { id: string; at: number; form: Form; lines: [string, Line][] }
export const DRAFTS = "station.drafts.v1";
export const getDrafts = () => readLS<Draft[]>(DRAFTS, []);
/** The invoice's time, as printed (24h). */
export const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export const plusDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA"); };

/** The sale's lines as the store takes them: the paid quantity, then the free one. */
export function toInput(lines: Map<string, Line>): SaleLineInput[] {
  const out: SaleLineInput[] = [];
  for (const [itemId, l] of lines) {
    const lot = l.lot ? { lotId: l.lot } : {};
    if (l.qty > 0) out.push({ itemId, qty: l.qty, unitPrice: l.price, ...(l.dk === "amount" || l.dk === "net" ? { discountPct: 0, ...(lineDisc(l) > 0 ? { discountAmount: lineDisc(l) } : {}) } : { discountPct: l.pct }), isFree: false, note: l.note, ...lot });
    if (l.free > 0) out.push({ itemId, qty: l.free, unitPrice: l.price, discountPct: 0, isFree: true, note: l.note, ...lot });
  }
  return out;
}
/** A saved invoice back on the board (paid and free lines of an item merged). */
export function fromSale(s: Pick<Sale, "lines">): Map<string, Line> {
  const m = new Map<string, Line>();
  for (const l of s.lines) {
    const cur = m.get(l.item_id) ?? { qty: 0, price: l.unit_price, pct: 0, free: 0, note: l.note ?? "", src: "manual" as const, freeAuto: false };
    if (l.is_free) cur.free += l.qty;
    else if (Number(l.discount_amount) > 0) { cur.qty += l.qty; cur.price = l.unit_price; cur.dk = "amount"; cur.amt = (cur.amt ?? 0) + Number(l.discount_amount); }
    else { cur.qty += l.qty; cur.price = l.unit_price; cur.pct = l.discount_pct; cur.dk = "pct"; }
    m.set(l.item_id, cur);
  }
  return m;
}
