import { Fragment } from "react";
import { ReceiptPage } from "./ReceiptPage";
import type { AppSettings } from "@/lib/settings-shared";
import { DEFAULT_COLS, colTitle, type InvoiceCol } from "@/lib/invoice-cols";
import { amountInWords } from "@/lib/tafqit";
import { money, num, CURRENCY } from "@/lib/utils";
import { DocSheet, SignatureBlock, th, td, type PrintExtras } from "./DocSheet";

const CENTER = new Set<InvoiceCol>(["qty", "free", "expiry", "lot", "disc"]);

/** «ملء الصفحة» steps by the number of lines: how much larger the text and the rows' padding get. */
const FILL_LEVELS = { light: { cap: 1.2, mult: 0.5 }, medium: { cap: 1.5, mult: 1 }, full: { cap: 1.9, mult: 1.4 } } as const;
function fillSteps(n: number, level: keyof typeof FILL_LEVELS) {
  const base = n <= 3 ? { font: 1.45, pad: 3 } : n <= 6 ? { font: 1.3, pad: 2.3 } : n <= 10 ? { font: 1.15, pad: 1.6 } : n <= 14 ? { font: 1.05, pad: 1.25 } : { font: 1, pad: 1 };
  const m = FILL_LEVELS[level].mult;
  return { font: Math.round(Math.min(1 + (base.font - 1) * m, FILL_LEVELS[level].cap) * 100) / 100, pad: Math.round(Math.max(1, 1 + (base.pad - 1) * m) * 100) / 100 };
}

export interface InvoiceLine {
  item_name: string;
  device_name: string | null;
  qty: number;
  unit_price: number | string;
  discount_pct: number | string;
  discount_amount?: number | string;
  is_free: boolean;
  line_total: number | string;
  note: string | null;
  /** Batches it was taken from (printed under the item when the station says so). */
  lots?: { lot: string; expiry?: string; qty: number }[] | null;
}

export interface InvoiceData {
  sale_no: number;
  /** The printed number when it differs from sale_no (a device letter: "B-1001"). */
  sale_ref?: string;
  sale_date: string;
  lab_name: string;
  lab_phone?: string | null;
  lab_address?: string | null;
  gross_total: number | string;
  discount_total: number | string;
  free_value: number | string;
  net_total: number | string;
  /** Taken off to round the net (inside the discount). */
  rounding?: number | string | null;
  notes: string | null;
  status: string;
  /** Sales representative (printed when the station's settings say so). */
  rep?: string | null;
  lines: InvoiceLine[];
}

/** The direct-sale invoice (A4), shaped by the report settings. */
export function InvoiceDoc({ s, sale, x = {}, showRep = true, title, extraMeta = [], showLots = false, totalsExtra = [], prevDebt = 0 }: {
  s: AppSettings; sale: InvoiceData; x?: PrintExtras; showRep?: boolean;
  /** Another title (a quotation). */
  title?: string;
  /** More rows in the header box (payment, due date, validity…). */
  extraMeta?: [string, string][];
  showLots?: boolean;
  /** More rows under the totals (paid, remaining…). */
  totalsExtra?: [string, number, "strong"?][];
  /** What the lab owed before this invoice: listed with the totals and added into «المجموع». */
  prevDebt?: number;
}) {
  const showNotes = s.showNotes && sale.lines.some((l) => l.note);
  // The columns: ت · الجهاز · المادة · العدد · الإكسباير · اللوت · السعر للواحد · المجموع. The expiry and
  // lot columns follow the batches setting (empty «—» where a line has none); the discount column
  // shows only when a line carries a discount.
  const lotCols = showLots;
  const discCol = s.showDiscount && sale.lines.some((l) => (x.freeTotals && l.is_free) || (!l.is_free && (Number(l.discount_pct) > 0 || Number(l.discount_amount) > 0)));
  const filled = x.headerFilled !== false;
  const head = filled ? { background: s.primaryColor, color: "#fff" } : { background: "#f3f4f6", color: s.primaryColor, borderBottom: `2px solid ${s.primaryColor}` };
  const layout = x.layout ?? "striped";
  // «ملء الصفحة»: few lines → larger text and taller rows, within the chosen level.
  const f = x.fill ? fillSteps(sale.lines.length, x.fill) : { font: 1, pad: 1 };
  const padY = Math.round((x.density === "compact" ? 3 : x.density === "relaxed" ? 10 : 6) * f.pad);
  const pad = `${padY}px 8px`;
  const cell = {
    ...td,
    padding: pad,
    borderBottom: layout === "plain" ? "none" : layout === "grid" ? "1px solid #d1d5db" : td.borderBottom,
    ...(layout === "grid" ? { border: "1px solid #d1d5db" } : {}),
  };
  const stripe = (i: number) => (layout === "striped" && i % 2 ? "#f9fafb" : "#fff");
  const row = (label: string, value: string, strong = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 12px", fontWeight: strong ? 800 : 500, borderTop: strong ? `2px solid ${s.primaryColor}` : undefined, color: strong ? s.primaryColor : undefined, fontSize: strong ? "1.1em" : undefined }}>
      <span>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>
        {value} {CURRENCY}
      </span>
    </div>
  );

  // Since free items count at their price in the total and come off as a discount, an invoice's
  // total includes them; an older one (saved before) left them out — told apart by its lines.
  const at = (l: InvoiceLine) => Number(l.qty) * Number(l.unit_price);
  const allAt = sale.lines.reduce((a, l) => a + at(l), 0);
  const paidAt = sale.lines.reduce((a, l) => a + (l.is_free ? 0 : at(l)), 0);
  const freeInTotal = Number(sale.free_value) > 0 && Math.abs(Number(sale.gross_total) - allAt) < Math.abs(Number(sale.gross_total) - paidAt);
  // Free items reach the totals box only when chosen in the settings; otherwise they add nothing and
  // take nothing off — the line says «مجاني» and the box shows the paid items alone.
  const freeBox = !!x.freeTotals;
  const freeOut = !freeBox && freeInTotal ? Number(sale.free_value) : 0;
  // The rounding is inside the discount: shown on its own row.
  const rounding = Math.max(0, Number(sale.rounding) || 0);
  const gross = Number(sale.gross_total) - freeOut, disc = Math.max(0, Number(sale.discount_total) - freeOut - rounding);
  const total = Number(sale.net_total) + Math.max(0, prevDebt);
  // The free items' value and the discount proper (a percentage or an amount), each on its own row.
  const freeLabel = x.freeLabel?.trim() || "خصم المجاني";
  const discLabel = x.discLabel?.trim() || "خصم المدفوع";
  const otherDisc = Math.max(0, Number(sale.discount_total) - rounding - (freeInTotal ? Number(sale.free_value) : 0));

  // A free quantity: its own line (as always), or folded into its item's line — in a column of its
  // own or as «10 + 2» (an item given only free keeps a line of its own).
  const freeShow = x.freeShow ?? "line";
  const discShow = x.discShow ?? "auto";
  const key = (l: InvoiceLine) => `${l.item_name}\u0000${l.device_name ?? ""}`;
  const rows: { l: InvoiceLine; free: number; lots: NonNullable<InvoiceLine["lots"]> }[] = [];
  if (freeShow === "line") for (const l of sale.lines) rows.push({ l, free: 0, lots: l.lots ?? [] });
  else {
    const paid = new Set(sale.lines.filter((l) => !l.is_free).map(key));
    const at = new Map<string, number>();
    for (const l of sale.lines) {
      if (!l.is_free) { if (!at.has(key(l))) at.set(key(l), rows.length); rows.push({ l, free: 0, lots: [...(l.lots ?? [])] }); }
      else if (!paid.has(key(l))) rows.push({ l, free: 0, lots: l.lots ?? [] });
    }
    for (const l of sale.lines) {
      if (!l.is_free || !paid.has(key(l))) continue;
      const r = rows[at.get(key(l))!];
      r.free += Number(l.qty) || 0;
      r.lots.push(...(l.lots ?? []));
    }
  }
  /** The discount cell: as typed (an amount or a %), or as Settings say. */
  const discCell = (l: InvoiceLine) => {
    if (l.is_free) return freeBox && freeInTotal ? "100%" : "—";
    const g = Number(l.qty) * Number(l.unit_price);
    const amt = Number(l.discount_amount) > 0 ? Number(l.discount_amount) : Math.round((g * Number(l.discount_pct || 0)) / 100);
    const pct = Number(l.discount_pct) > 0 ? Number(l.discount_pct) : g > 0 ? Math.round((amt / g) * 1000) / 10 : 0;
    if (discShow === "net") return Number(l.qty) > 0 ? money(Math.round(Number(l.line_total) / Number(l.qty))) : "—";
    if (amt <= 0) return "—";
    if (discShow === "amount") return money(amt);
    if (discShow === "pct") return `${num(pct)}%`;
    if (discShow === "both") return `${money(amt)} (${num(pct)}%)`;
    return Number(l.discount_amount) > 0 ? money(Number(l.discount_amount)) : `${num(l.discount_pct)}%`;
  };
  // The columns in the chosen order; each still shows only when it has something to print.
  const anyFree = rows.some((r) => r.free > 0 || r.l.is_free);
  const show: Record<InvoiceCol, boolean> = {
    device: s.showDevice, item: true, qty: true, free: freeShow === "column" && anyFree, expiry: lotCols, lot: lotCols,
    price: true, disc: discCol, total: true, notes: showNotes,
  };
  const cols = (x.cols ?? DEFAULT_COLS).filter((c) => c.on && show[c.k]).map((c) => c.k);

  if (x.receipt) return <ReceiptDoc s={s} sale={sale} title={title} rows={rows} gross={gross} disc={freeBox && freeInTotal ? otherDisc : disc} freeOff={freeBox && freeInTotal ? Number(sale.free_value) : 0} freeLabel={freeLabel} discLabel={discLabel} rounding={rounding} total={total} prevDebt={prevDebt} words={!!x.words} freeBox={freeBox} totalsExtra={totalsExtra} extraMeta={extraMeta} />;

  return (
    <DocSheet
      s={s}
      title={(title ?? s.invoiceTitle) + (sale.status === "cancelled" ? " (ملغاة)" : "")}
      // The number and date in the sheet's top-left corner; the lab's details in the box.
      corner={[["رقم الفاتورة", sale.sale_ref || String(sale.sale_no)], ["التاريخ", sale.sale_date]]}
      meta={[
        ["المختبر", sale.lab_name],
        ...(x.phone === "on" || (x.phone === "auto" && sale.lab_phone) ? ([["الهاتف", sale.lab_phone || "—"]] as [string, string][]) : []),
        ...(sale.lab_address ? ([["العنوان", sale.lab_address]] as [string, string][]) : []),
        ...(showRep && sale.rep ? ([["المندوب", sale.rep]] as [string, string][]) : []),
        ...extraMeta,
      ]}
      x={x}
      code={sale.sale_ref || String(sale.sale_no)}
    >
      <table data-layout={layout} data-testid="invoice-lines" data-fill={f.font > 1 ? f.font : undefined} data-free={freeShow} data-disc={discShow} style={{ width: "100%", borderCollapse: "collapse", fontSize: f.font > 1 ? `${f.font}em` : undefined }}>
        <thead>
          <tr style={head}>
            <th style={{ ...th, width: 34, textAlign: "center" }}>ت</th>
            {cols.map((k) => <th key={k} data-col={k} style={{ ...th, ...(CENTER.has(k) ? { textAlign: "center" } : {}) }}>{k === "disc" && discShow === "net" && !x.cols?.find((c) => c.k === "disc")?.t ? "السعر بعد الخصم" : colTitle(k, x.cols)}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const l = r.l;
            const lots = r.lots;
            const many = lots.length > 1;
            const freeBadge = (
              <span style={{ marginInlineStart: 6, fontSize: "0.8em", background: "#dcfce7", color: "#166534", borderRadius: 999, padding: "1px 8px" }}>
                مجاني FREE
              </span>
            );
            const cellOf = (k: InvoiceCol) => {
              switch (k) {
                case "device": return <td style={cell}>{l.device_name || "—"}</td>;
                case "item": return <td style={{ ...cell, fontWeight: 600 }}>{l.item_name}{l.is_free && freeBadge}</td>;
                case "qty": return (
                  <td style={{ ...cell, textAlign: "center" }} data-testid="invoice-qty">
                    {freeShow === "plus" && r.free > 0 ? <>{l.qty} + {r.free} <span style={{ fontSize: "0.75em", color: "#166534" }}>مجاني</span></> : l.qty}
                  </td>
                );
                case "free": return <td style={{ ...cell, textAlign: "center", color: "#166534", fontWeight: 600 }} data-testid="invoice-free">{l.is_free ? l.qty : r.free > 0 ? r.free : "—"}</td>;
                case "expiry": return <td style={{ ...cell, textAlign: "center", fontVariantNumeric: "tabular-nums" }} dir="ltr">{[...new Set(lots.map((b) => b.expiry).filter(Boolean))].join(" / ") || "—"}</td>;
                case "lot": return <td style={{ ...cell, textAlign: "center" }} dir="ltr">{lots.map((b) => `${b.lot}${many ? ` (${b.qty})` : ""}`).join(" / ") || "—"}</td>;
                case "price": return <td style={cell}>{l.is_free ? (freeBox && freeInTotal ? money(l.unit_price) : "مجاني") : money(l.unit_price)}</td>;
                case "disc": return <td style={{ ...cell, textAlign: "center" }} data-testid="invoice-disc">{discCell(l)}</td>;
                case "total": return <td style={{ ...cell, fontWeight: 700 }}>{l.is_free && !freeBox ? "مجاني" : money(l.line_total)}</td>;
                case "notes": return <td style={{ ...cell, color: "#6b7280" }}>{l.note || ""}</td>;
              }
            };
            return (
              <tr key={i} style={{ background: stripe(i) }}>
                <td style={{ ...cell, textAlign: "center" }}>{i + 1}</td>
                {cols.map((k) => <Fragment key={k}>{cellOf(k)}</Fragment>)}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 24, marginTop: 16, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          {sale.notes && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontWeight: 700, color: s.primaryColor }}>ملاحظات</div>
              <div style={{ whiteSpace: "pre-line" }}>{sale.notes}</div>
            </div>
          )}
          {s.showTerms && s.terms && (
            <div>
              <div style={{ fontWeight: 700, color: s.primaryColor }}>الشروط</div>
              <div style={{ whiteSpace: "pre-line", color: "#4b5563", fontSize: "0.9em" }}>{s.terms}</div>
            </div>
          )}
        </div>
        <div style={{ minWidth: 280, border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
          {row("الإجمالي", money(gross))}
          {!freeBox ? (
            s.showDiscount && disc > 0 && <div data-total="الخصم">{row(discLabel, money(disc))}</div>
          ) : freeInTotal ? (
            // Two rows, never added together: what the free items take off, then the discount itself.
            <>
              <div data-total="free-disc">{row(freeLabel, money(sale.free_value))}</div>
              {s.showDiscount && otherDisc > 0 && <div data-total="الخصم">{row(discLabel, money(otherDisc))}</div>}
            </>
          ) : (
            <>
              {s.showDiscount && Number(sale.discount_total) - rounding > 0 && row(discLabel, money(Number(sale.discount_total) - rounding))}
              {Number(sale.free_value) > 0 && row("قيمة المواد المجانية", money(sale.free_value))}
            </>
          )}
          {rounding > 0 && <div data-total="التقريب" data-testid="invoice-rounding">{row("التقريب", money(rounding))}</div>}
          {prevDebt > 0 && <div data-total="ديون سابقة">{row("ديون سابقة", money(prevDebt))}</div>}
          <div data-total="المجموع">{row("المجموع", money(total), true)}</div>
          {totalsExtra.map(([label, v, strong]) => <div key={label} data-total={label}>{row(label, money(v), strong === "strong")}</div>)}
        </div>
      </div>

      {x.words && <div data-testid="invoice-words" style={{ marginTop: 10, fontWeight: 700, color: s.primaryColor }}>{amountInWords(total)}</div>}

      {x.fillNotes && sale.lines.length <= 10 && (
        <div data-testid="doc-fill-notes" style={{ marginTop: 18, border: "1px solid #e5e7eb", borderRadius: 10, padding: "8px 14px" }}>
          <div style={{ fontWeight: 700, color: s.primaryColor }}>ملاحظات</div>
          {Array.from({ length: sale.lines.length <= 4 ? 5 : 3 }, (_, i) => <div key={i} style={{ height: 26, borderBottom: "1px dashed #d1d5db" }} />)}
        </div>
      )}

      <SignatureBlock s={s} left={<div style={{ color: "#6b7280" }}>توقيع المستلم<div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} /></div>} />
    </DocSheet>
  );
}

/** The narrow 80 mm receipt (a thermal printer): the company, the invoice, its items and totals. */
function ReceiptDoc({ s, sale, title, rows, gross, disc, freeOff, freeLabel, discLabel, rounding, total, prevDebt, words, freeBox, totalsExtra, extraMeta }: {
  s: AppSettings; sale: InvoiceData; title?: string; rows: { l: InvoiceLine; free: number }[]; gross: number; disc: number; freeOff: number; freeLabel: string; discLabel: string; rounding: number; total: number; prevDebt: number;
  words: boolean; freeBox: boolean; totalsExtra: [string, number, "strong"?][]; extraMeta: [string, string][];
}) {
  const line = (label: string, value: string, strong = false) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: strong ? 800 : 500, fontSize: strong ? "1.1em" : undefined }}><span>{label}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span></div>
  );
  const rule = <div style={{ borderTop: "1px dashed #555", margin: "6px 0" }} />;
  return (
    <div id="doc-sheet" className="doc-receipt" data-testid="doc-receipt" dir="rtl" style={{ width: "72mm", margin: "0 auto", padding: "4mm", background: "#fff", color: "#000", fontSize: 12, lineHeight: 1.45, fontFamily: "var(--font-sans)" }}>
      <ReceiptPage />
      <div style={{ textAlign: "center" }}>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{s.companyName}</div>
        {s.phone && <div dir="ltr">{s.phone}</div>}
        <div style={{ fontWeight: 700, marginTop: 4 }}>{(title ?? s.invoiceTitle) + (sale.status === "cancelled" ? " (ملغاة)" : "")}</div>
      </div>
      {rule}
      {line("رقم", sale.sale_ref || String(sale.sale_no))}
      {line("التاريخ", sale.sale_date)}
      {line("المختبر", sale.lab_name)}
      {extraMeta.map(([k, v]) => <div key={k}>{line(k, v)}</div>)}
      {rule}
      {rows.map((r, i) => (
        <div key={i} style={{ marginBottom: 4 }} data-testid="receipt-line">
          <div style={{ fontWeight: 600 }}>{r.l.item_name}{r.l.is_free ? " — مجاني" : ""}</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontVariantNumeric: "tabular-nums" }}>
            <span>{r.l.qty}{r.free > 0 ? ` + ${r.free} مجاني` : ""} × {money(r.l.unit_price)}</span>
            <span>{r.l.is_free && !freeBox ? "مجاني" : money(r.l.line_total)}</span>
          </div>
        </div>
      ))}
      {rule}
      {line("الإجمالي", money(gross))}
      {freeOff > 0 && line(freeLabel, money(freeOff))}
      {disc > 0 && line(discLabel, money(disc))}
      {rounding > 0 && line("التقريب", money(rounding))}
      {prevDebt > 0 && line("ديون سابقة", money(prevDebt))}
      {line(`المجموع (${CURRENCY})`, money(total), true)}
      {totalsExtra.map(([k, v, st]) => <div key={k}>{line(k, money(v), st === "strong")}</div>)}
      {words && <div style={{ marginTop: 6, fontWeight: 600 }} data-testid="receipt-words">{amountInWords(total)}</div>}
      {rule}
      <div style={{ textAlign: "center", fontSize: 11 }}>{s.footerText || "شكراً لتعاملكم معنا"}</div>
    </div>
  );
}
