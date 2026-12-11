/** The printed invoice's columns: which show and in what order (Settings → الطباعة). */
export type InvoiceCol = "device" | "item" | "qty" | "free" | "expiry" | "lot" | "price" | "disc" | "total" | "notes";
/** A column: shown or not, and its own title when the company renamed it (empty: the usual one). */
export interface ColPick { k: InvoiceCol; on: boolean; t?: string }
/** Each column, its title, and whether it can be hidden (the item, quantity, price and total always print). */
export const INVOICE_COLS: [InvoiceCol, string, boolean][] = [
  ["device", "الجهاز", true], ["item", "المادة", false], ["qty", "العدد", false], ["free", "المجاني", true],
  ["expiry", "الإكسباير", true], ["lot", "اللوت", true], ["price", "السعر للواحد", false], ["disc", "الخصم", true],
  ["total", "المجموع", false], ["notes", "ملاحظات", true],
];
/** A column's printed title: the company's own, or the usual one. */
export const colTitle = (k: InvoiceCol, cols?: ColPick[]) => cols?.find((c) => c.k === k)?.t || INVOICE_COLS.find(([c]) => c === k)![1];
/** As the invoice has always printed. */
export const DEFAULT_COLS: ColPick[] = INVOICE_COLS.map(([k]) => ({ k, on: true }));
/** A saved list made safe: every column once, unknown ones dropped, the fixed ones on. */
export function cleanCols(v: unknown): ColPick[] {
  const list = Array.isArray(v) ? v : [];
  const seen = new Set<InvoiceCol>();
  const out: ColPick[] = [];
  for (const x of list) {
    const k = (x as ColPick)?.k;
    const def = INVOICE_COLS.find(([c]) => c === k);
    if (!def || seen.has(k)) continue;
    seen.add(k);
    const t = String((x as ColPick).t ?? "").trim().slice(0, 30);
    out.push({ k, on: def[2] ? (x as ColPick).on !== false : true, ...(t && t !== def[1] ? { t } : {}) });
  }
  for (const [k] of INVOICE_COLS) if (!seen.has(k)) out.splice(INVOICE_COLS.findIndex(([c]) => c === k), 0, { k, on: true });
  return out;
}
