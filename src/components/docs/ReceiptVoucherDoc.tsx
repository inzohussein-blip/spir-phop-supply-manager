import type { CSSProperties, ReactNode } from "react";
import type { AppSettings } from "@/lib/settings-shared";
import { DocSheet, type PrintExtras } from "./DocSheet";
import { VoucherFit } from "./VoucherFit";
import { amountInWords } from "@/lib/tafqit";
import { money, CURRENCY } from "@/lib/utils";

const row: CSSProperties = { display: "flex", alignItems: "baseline", gap: 10, padding: "6px 0", borderBottom: "1px dashed #d1d5db" };
const label: CSSProperties = { color: "#6b7280", whiteSpace: "nowrap" };
function Field({ k, children, testId, wide }: { k: string; children: ReactNode; testId?: string; wide?: boolean }) {
  return <div style={{ ...row, gridColumn: wide ? "1 / -1" : undefined }} data-testid={testId}><span style={label}>{k}:</span><span style={{ fontWeight: 600, flex: 1 }}>{children}</span></div>;
}

/** What a printed receipt voucher shows (a payment, as kept when it was written). */
export interface VoucherData {
  ref: string; date: string; time?: string; from: string; amount: number;
  method?: string; forText?: string; note?: string | null; invoice?: string;
  prev?: number; next?: number; receivedBy?: string;
}
/** The voucher's own options (Settings → «سند القبض»); the letterhead, font and colours are the invoice's. */
export interface VoucherOptions {
  paper: "A5L" | "A4" | "A5"; title: string; words: boolean; balances: boolean; time: boolean; method: boolean; sign1: string; sign2: string;
}

/**
 * «سند قبض»: the money received from a lab — part of what it owes, or all of it. Drawn on the company's
 * letterhead like the invoice (logo, colours, font, watermark, pre-printed paper), on half an A4 sheet
 * by default: number, date and time; received from; the amount in figures and in words; what for;
 * the balance before and after; the receiver's name and signature.
 */
export function ReceiptVoucherDoc({ s, x, o, v, fit = true }: { s: AppSettings; x: PrintExtras; o: VoucherOptions; v: VoucherData; fit?: boolean }) {
  const base = (13 * s.fontScale) / 100;
  const corner: [string, ReactNode][] = [["رقم السند", v.ref], ["التاريخ", v.date], ...(o.time && v.time ? ([["الوقت", v.time]] as [string, ReactNode][]) : [])];
  const signs = [o.sign1, o.sign2].map((t) => t.trim()).filter(Boolean);
  const half = o.paper === "A5L";
  return (
    <DocSheet s={s} x={{ ...x, fill: undefined, fillNotes: false, barcode: x.barcode }} code={v.ref} title={o.title || "سند قبض"} corner={corner} minHeight={half ? 559 : 1123}>
      {half && fit && <VoucherFit />}
      <div data-testid="voucher" data-paper={o.paper} style={{ fontSize: base * 1.05, margin: half ? "-6px 0" : undefined }}>
        <div style={{ display: "grid", gridTemplateColumns: half ? "minmax(0, 1.4fr) minmax(0, 1fr)" : "1fr", columnGap: 24 }}>
          <Field k="استلمنا من السيد/السادة" testId="voucher-from">{v.from}</Field>
          <div style={{ ...row, alignItems: "center" }}>
            <span style={label}>المبلغ:</span>
            <span data-testid="voucher-amount" style={{ fontWeight: 800, fontSize: base * 1.4, color: s.primaryColor, border: `2px solid ${s.accentColor}`, borderRadius: 8, padding: "0 12px", fontVariantNumeric: "tabular-nums" }}>
              {money(v.amount)} {CURRENCY}
            </span>
          </div>
          {o.words && <Field k="المبلغ كتابةً" testId="voucher-words" wide>{amountInWords(v.amount)}</Field>}
          <Field k="وذلك عن" wide={!(o.method && v.method)}>{v.forText || (v.invoice ? `تسديد من حساب الفاتورة ${v.invoice}` : `تسديد من حساب ${v.from}`)}</Field>
          {o.method && v.method && <Field k="طريقة الدفع">{v.method}</Field>}
          {v.note && <Field k="ملاحظة" wide>{v.note}</Field>}
        </div>
        {o.balances && v.prev != null && v.next != null && (
          <div data-testid="voucher-balances" style={{ marginTop: half ? 8 : 14, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {([["الطلب السابق", v.prev], ["المبلغ المستلم", v.amount], ["الطلب الحالي", v.next]] as [string, number][]).map(([k, n], i) => (
              <div key={k} style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: half ? "3px 8px" : "6px 10px", background: i === 2 ? "#f9fafb" : "#fff", textAlign: "center" }}>
                <span style={{ color: "#6b7280", fontSize: base * 0.9 }}>{k}: </span>
                <b style={{ fontVariantNumeric: "tabular-nums" }}>{money(n)} {CURRENCY}</b>
              </div>
            ))}
          </div>
        )}
        {signs.length > 0 && (
          <div style={{ marginTop: half ? 6 : 40, display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24 }}>
            {signs.map((t, i) => (
              <div key={i} style={{ minWidth: 170, textAlign: "center" }} data-testid="voucher-sign">
                <div style={{ height: half ? 26 : 50 }} />
                <div style={{ borderTop: "1px solid #9ca3af", paddingTop: 2, fontWeight: 700 }}>{t}{i === 0 && v.receivedBy ? <span style={{ color: "#4b5563", fontWeight: 500 }}> — {v.receivedBy}</span> : null}</div>
              </div>
            ))}
            {s.showStamp && s.stamp && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.stamp} alt="" style={{ height: half ? 56 : 100, objectFit: "contain", opacity: 0.9 }} />
            )}
          </div>
        )}
      </div>
    </DocSheet>
  );
}
