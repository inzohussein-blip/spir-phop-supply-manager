"use client";

import { Barcode } from "@/components/docs/Barcode";
import { LABEL_SIZES, type LabelSize } from "@/lib/supply/prefs";

/**
 * «ملصق الطرد» (Settings → شاشة البيع): one sticker per box of an invoice — the company, the
 * lab and its phone, the invoice number as a Code128 barcode and the date, and «1 / 3» when the
 * order goes in several boxes. Each sticker is its own print page sized to the label, which is how
 * thermal label printers feed one sticker per page. Shown only while printing.
 */
export function PackLabels({ company, lab, phone, invoice, date, size = "60x40", copies = 1 }: {
  company: string; lab: string; phone?: string | null; invoice: string; date: string; size?: LabelSize; copies?: number;
}) {
  const { w, h } = LABEL_SIZES[size] ?? LABEL_SIZES["60x40"];
  const n = Math.max(1, copies);
  const small = h <= 25;
  return (
    <>
      <style>{`@media print { @page { size: ${w}mm ${h}mm; margin: 0; } html, body { background: #fff !important; } .pack-label svg { width: 100%; height: 100%; } }`}</style>
      <div className="hidden print:block" data-testid="pack-labels">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="pack-label" dir="rtl"
            style={{
              width: `${w}mm`, height: `${h}mm`, boxSizing: "border-box", padding: small ? "1mm 1.5mm" : "2mm 2.5mm",
              display: "flex", flexDirection: "column", gap: "0.8mm", overflow: "hidden", background: "#fff", color: "#000",
              breakAfter: i < n - 1 ? "page" : "auto", pageBreakAfter: i < n - 1 ? "always" : "auto",
            }}>
            {!small && <div style={{ fontSize: "7pt", color: "#333", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{company}</div>}
            <div style={{ fontWeight: 800, fontSize: small ? "9pt" : h >= 50 ? "15pt" : "12pt", lineHeight: 1.15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lab}</div>
            {!small && phone && <div dir="ltr" style={{ fontSize: "8pt", textAlign: "right" }}>{phone}</div>}
            <div style={{ flex: 1, minHeight: 0 }}><Barcode text={invoice} /></div>
            <div dir="ltr" style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: small ? "6.5pt" : "8pt", lineHeight: 1 }}>
              <b style={{ fontFamily: "ui-monospace, monospace" }}>{invoice}</b>
              <span>{date}</span>
              {n > 1 && <b>{i + 1} / {n}</b>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
