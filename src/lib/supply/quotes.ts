"use client";

/**
 * Quotations («عروض الأسعار»): the same lines as an invoice, without touching the stock. A
 * quotation stays open until its validity date, and turns into an invoice from the order board
 * (it then shows «تحوّلت إلى فاتورة» with the invoice's number).
 */

import { readLS, writeLS, newId, todayYmd, ymd } from "@/lib/local/util";
import { kvGet, kvSet } from "@/lib/local/kv";
import { buildSale, getDeviceTag, getSales, K, saleRef, type SaleLine } from "./store";
import type { SaleInput } from "./types";

export interface Quote {
  id: string;
  quote_no: number;
  quote_ref: string;
  date: string;
  valid_until: string;
  lab_id: string | null;
  lab_name: string;
  lab_phone: string | null;
  rep: string | null;
  notes: string | null;
  lines: SaleLine[];
  gross_total: number;
  discount_total: number;
  free_value: number;
  net_total: number;
  status: "open" | "converted" | "cancelled";
  sale_id?: string;
  /** Taken by a rep on the rep page («طلب مندوب»), waiting for the station to turn it into an invoice. */
  origin?: "rep";
  created_at: number;
  edited_at?: number;
}
export type QuoteState = Quote["status"] | "expired";

export const getQuotes = () => readLS<Quote[]>(K.quotes, []);
export const getQuote = (id: string) => getQuotes().find((q) => q.id === id) ?? null;
/** Open, converted, cancelled — or expired (open past its validity date). */
export const quoteState = (q: Quote, today = todayYmd()): QuoteState => (q.status === "open" && q.valid_until < today ? "expired" : q.status);
export const QUOTE_LABEL: Record<QuoteState, string> = { open: "مفتوح", converted: "تحوّل إلى فاتورة", cancelled: "ملغى", expired: "منتهي الصلاحية" };

function nextQuoteNo(): { no: number; ref: string } {
  const tag = getDeviceTag();
  const mine = getQuotes().filter((q) => (q.quote_ref ?? "").startsWith(tag ? `${tag}-Q` : "Q"));
  const last = Math.max(0, Number(kvGet(K.quoteCounter)) || 0, ...mine.map((q) => q.quote_no || 0));
  kvSet(K.quoteCounter, String(last + 1));
  return { no: last + 1, ref: `${tag ? `${tag}-` : ""}Q${last + 1}` };
}
const plusDays = (date: string, days: number) => { const d = new Date(`${date}T00:00:00`); d.setDate(d.getDate() + days); return ymd(d); };

/** Save a new quotation, or update one (`id`). Stock is not checked (a warning on the board). */
export async function saveQuote(input: Omit<SaleInput, "labId"> & { id?: string; labId?: string | null; labName: string; labPhone?: string; validDays: number; validUntil?: string; origin?: "rep" }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const labName = String(input.labName ?? "").trim().slice(0, 120);
  if (!labName) return { ok: false, error: "أدخل اسم المختبر" };
  const b = buildSale({ ...input, labId: input.labId ?? "" }, { stock: false });
  if (!b.ok) return b;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? "")) ? String(input.date) : todayYmd();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(String(input.validUntil ?? "")) ? String(input.validUntil) : plusDays(date, Math.max(1, input.validDays || 15));
  const quotes = getQuotes();
  const old = input.id ? quotes.find((q) => q.id === input.id) : undefined;
  if (old && old.status !== "open") return { ok: false, error: "العرض مغلق — لا يمكن تعديله" };
  const base = {
    date, valid_until: valid, lab_id: input.labId || null, lab_name: labName, lab_phone: String(input.labPhone ?? "").trim() || null,
    rep: String(input.rep ?? "").trim().slice(0, 80) || null, notes: String(input.notes ?? "").trim().slice(0, 500) || null,
    lines: b.lines, gross_total: b.totals.gross_total, discount_total: b.totals.discount_total, free_value: b.totals.free_value, net_total: b.totals.net_total,
  };
  if (old) {
    writeLS(K.quotes, quotes.map((q) => (q.id === old.id ? { ...q, ...base, edited_at: Date.now() } : q)));
    return { ok: true, id: old.id };
  }
  const num = nextQuoteNo();
  const q: Quote = { id: newId(), quote_no: num.no, quote_ref: num.ref, ...base, status: "open", ...(input.origin === "rep" ? { origin: "rep" as const } : {}), created_at: Date.now() };
  writeLS(K.quotes, [...quotes, q]);
  return { ok: true, id: q.id };
}
export async function cancelQuote(id: string): Promise<void> {
  writeLS(K.quotes, getQuotes().map((q) => (q.id === id && q.status === "open" ? { ...q, status: "cancelled" as const } : q)));
}
export async function deleteQuote(id: string): Promise<void> {
  writeLS(K.quotes, getQuotes().filter((q) => q.id !== id));
}
/** The quotation became invoice `saleId`. */
export function markQuoteConverted(id: string, saleId: string): void {
  writeLS(K.quotes, getQuotes().map((q) => (q.id === id ? { ...q, status: "converted" as const, sale_id: saleId } : q)));
}
/** The invoice number a converted quotation became. */
export const quoteSaleRef = (q: Quote) => { const s = q.sale_id ? getSales().find((x) => x.id === q.sale_id) : undefined; return s ? saleRef(s) : null; };
