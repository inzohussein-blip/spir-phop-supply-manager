"use client";

/** The station's records: their types, the keys they are kept under, and reading them. Part of lib/supply/store (see store.ts). */

import { readLS, writeLS } from "@/lib/local/util";
import { cleanSettings, type AppSettings, type ImageKind } from "@/lib/settings-shared";

export interface Lab {
  id: string;
  name: string;
  owner_name?: string;
  phone?: string;
  city?: string;
  address?: string;
  is_active: boolean;
  notes?: string;
  created_at: number;
  /** What the lab owed before its first invoice here («رصيد سابق»). */
  opening_balance?: number;
  /** Most it may owe; the order board warns beyond it (0 / unset: no limit). */
  credit_limit?: number;
}
export interface Device { id: string; name: string; kind?: string; notes?: string }
export interface Item {
  id: string;
  name: string;
  deviceId?: string;
  price: number;
  discount_pct: number;
  cost: number;
  quantity: number;
  unit: string;
  notes?: string;
  is_active: boolean;
  /** Alert when the stock falls to this (المخزن ← الحد الأدنى); unset → 3. */
  min_qty?: number;
  /** Nearest expiry date of the batch in stock (YYYY-MM-DD). */
  expiry?: string;
  /** Its movement history is complete (it starts from zero), so the balance can be recomputed
   *  from it — which keeps the stock right when several devices sell offline and then sync. */
  ledger?: boolean;
  /** The GS1 product code (GTIN) read from its box: a scan fills in the item. */
  gtin?: string;
  /** Pieces in a carton (sold by the carton or the piece at the sales station); unset: by the piece. */
  pack?: number;
}
export type MoveKind = "in" | "sale" | "free" | "adjust" | "return";
export interface Move {
  id: string; itemId: string; qty: number; kind: MoveKind; unit_cost?: number; note?: string; at: number;
  saleId?: string; returnId?: string; purchaseId?: string; countId?: string;
  /** The batch it came from / went to (none: stock without a batch). */
  lotId?: string;
  /** A write-off of spoiled or expired stock («إتلاف»), counted as a loss. */
  dispose?: boolean;
  /** Stock in from a purchase: the item's average cost before it (put back exactly if it is undone). */
  prev_cost?: number;
}
/** A batch of an item: its number and expiry. Its balance is the sum of its movements. */
export interface Lot { id: string; item_id: string; lot: string; expiry?: string; created_at: number }
/** The part of an invoice line taken from one batch. */
export interface LineLot { lot_id: string; lot: string; expiry?: string; qty: number }
export interface SaleLine {
  item_id: string;
  item_name: string;
  device_name: string | null;
  device_kind: string | null;
  qty: number;
  unit_price: number;
  discount_pct: number;
  /** The line's discount entered as an amount (the invoice shows it so); `discount_pct` is then its share. */
  discount_amount?: number;
  is_free: boolean;
  line_gross: number;
  line_discount: number;
  line_total: number;
  unit_cost: number;
  note: string | null;
  /** Batches it was taken from (first expiring first); the rest had no batch. */
  lots?: LineLot[];
}
export interface Sale {
  id: string;
  sale_no: number;
  /** The number as printed: this device's letter (Settings) and its number, e.g. "B-1001". */
  sale_ref?: string;
  sale_date: string;
  lab_id: string;
  lab_name: string;
  gross_total: number;
  discount_total: number;
  free_value: number;
  net_total: number;
  cost_total: number;
  /** Taken off the net to round it (Settings → «تقريب المجموع»), counted inside the discount. */
  rounding?: number;
  status: "done" | "cancelled";
  notes: string | null;
  /** Sales representative who made the sale (Settings → «المندوبون»). */
  rep?: string | null;
  lines: SaleLine[];
  created_at: number;
  /** Last edit of a saved invoice (the order board, «?edit=»). */
  edited_at?: number;
  /** When it went to the trash («سلة المحذوفات»). */
  deleted_at?: number;
  /** Cash (paid at once) or credit (added to the lab's balance, due on `due_date`). */
  pay?: "cash" | "credit";
  due_date?: string;
  /** The quotation it came from. */
  quote_id?: string;
  /** When the goods were handed to the lab (Settings → «حالة التسليم»); absent: not delivered yet. */
  delivered_at?: number;
}

/** A payment from a lab (سند قبض). */
export interface Payment {
  id: string; receipt_no: number; receipt_ref: string; lab_id: string; lab_name: string; date: string; amount: number;
  method: "cash" | "transfer" | "cheque"; note: string | null; sale_id?: string; created_at: number;
  /** Collected by this rep (from «مندوب», confirmed at «محطة المندوبين والتوصيل»). */
  rep?: string;
  /** The receipt voucher: the time it was written, who received the money, what it was for
   *  («وذلك عن»), and the lab's balance just before and after it (kept as printed then). */
  time?: string; received_by?: string; for_text?: string; prev_balance?: number; new_balance?: number;
}
/** Items given back from an invoice (إشعار مرتجع). */
export interface ReturnLine { line: number; item_id: string; item_name: string; qty: number; unit_price: number; amount: number; unit_cost: number; lots?: LineLot[] }
export interface SaleReturn {
  id: string; return_no: number; return_ref: string; sale_id: string; sale_ref: string; lab_id: string; lab_name: string; date: string;
  /** Taken off the lab's balance, or paid back in cash. */
  refund: "credit" | "cash";
  lines: ReturnLine[]; total: number; cost_total: number; note: string | null; created_at: number;
}
/** A lab's own price for an item. */
export interface LabPrice { id: string; lab_id: string; item_id: string; price?: number; discount_pct?: number }
/** Buy `buy`, get `free` free — for one item or every item of a device. */
export interface Promo { id: string; name: string; item_id?: string; device_id?: string; buy: number; free: number; from?: string; to?: string; active: boolean }
/** A stocktake: the counted quantities and the differences written as adjustments. */
export interface CountLine { item_id: string; item_name: string; lot_id?: string; lot?: string; system: number; counted: number; diff: number; value: number }
export interface StockCount { id: string; date: string; note: string | null; lines: CountLine[]; created_at: number }

export const K = {
  labs: "station.labs.v1",
  devices: "station.devices.v1",
  items: "station.items.v1",
  moves: "station.moves.v1",
  sales: "station.sales.v1",
  settings: "station.settings.v1",
  counter: "station.counter.v1",
  backupAt: "station.backupAt.v1",
  deviceTag: "station.deviceTag.v1",
  trash: "station.trash.v1",
  prefs: "station.prefs.v1",
  pages: "station.pages.v1",
  lots: "station.lots.v1",
  payments: "station.payments.v1",
  receiptCounter: "station.receiptCounter.v1",
  returns: "station.returns.v1",
  returnCounter: "station.returnCounter.v1",
  quotes: "station.quotes.v1",
  quoteCounter: "station.quoteCounter.v1",
  labPrices: "station.labPrices.v1",
  promos: "station.promos.v1",
  counts: "station.counts.v1",
};


// ── Reads ────────────────────────────────────────────────────────────────────
export const getLabs = () => readLS<Lab[]>(K.labs, []);
export const getDevices = () => readLS<Device[]>(K.devices, []);
export const getItems = () => readLS<Item[]>(K.items, []);
export const getMoves = () => readLS<Move[]>(K.moves, []);
export const getSales = () => readLS<Sale[]>(K.sales, []);
export const getTrash = () => readLS<Sale[]>(K.trash, []);
export const getLots = () => readLS<Lot[]>(K.lots, []);
export const getPayments = () => readLS<Payment[]>(K.payments, []);
export const getReturns = () => readLS<SaleReturn[]>(K.returns, []);
export const getLabPrices = () => readLS<LabPrice[]>(K.labPrices, []);
export const getPromos = () => readLS<Promo[]>(K.promos, []);
export const getCounts = () => readLS<StockCount[]>(K.counts, []);
export function getSettings(): AppSettings {
  const saved = readLS<Partial<AppSettings>>(K.settings, {});
  const img = (k: ImageKind) => (typeof saved[k] === "string" && /^data:image\//.test(saved[k] as string) ? (saved[k] as string) : "");
  return { ...cleanSettings(saved as Record<string, unknown>), logo: img("logo"), signature: img("signature"), stamp: img("stamp") };
}

// ── Sales ────────────────────────────────────────────────────────────────────
/** This device's letter in its invoice numbers (kept on this device only). */
export const getDeviceTag = () => readLS<string>(K.deviceTag, "");
export function setDeviceTag(tag: string) {
  writeLS(K.deviceTag, tag.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 2));
}
/** How an invoice number is shown. */
export const saleRef = (s: Pick<Sale, "sale_no" | "sale_ref">) => s.sale_ref || String(s.sale_no);
