import type { CSSProperties, ReactNode } from "react";
import type { AppSettings } from "@/lib/settings-shared";
import { Barcode } from "./Barcode";
import { QrCode } from "@/components/station/QrCode";
import { PrintFit } from "./PrintFit";
// The invoice fonts (Settings → «خط الفاتورة»): bundled, so they print offline; a browser only fetches the one in use.
import "@fontsource/cairo/arabic-400.css";
import "@fontsource/cairo/arabic-700.css";
import "@fontsource/cairo/latin-400.css";
import "@fontsource/cairo/latin-700.css";
import "@fontsource/tajawal/arabic-400.css";
import "@fontsource/tajawal/arabic-700.css";
import "@fontsource/tajawal/latin-400.css";
import "@fontsource/tajawal/latin-700.css";
import "@fontsource/noto-naskh-arabic/arabic-400.css";
import "@fontsource/noto-naskh-arabic/arabic-700.css";
import "@fontsource/noto-naskh-arabic/latin-400.css";
import "@fontsource/noto-naskh-arabic/latin-700.css";
import "@fontsource/amiri/arabic-400.css";
import "@fontsource/amiri/arabic-700.css";
import "@fontsource/amiri/latin-400.css";
import "@fontsource/amiri/latin-700.css";

/** Optional print options of the sales station (محطة البيع ← الإعدادات); absent → the plain sheet. */
export interface PrintExtras {
  layout?: "striped" | "lines" | "grid" | "plain";
  density?: "compact" | "normal" | "relaxed";
  headerFilled?: boolean;
  /** QR code text at the bottom ("" → none), its caption, and the logo in its middle. */
  qr?: string;
  qrCaption?: string;
  qrLogo?: boolean;
  /** Paper already printed with the letterhead: header/footer left blank (mm kept). */
  prePrinted?: boolean;
  prePrintedTop?: number;
  prePrintedBottom?: number;
  /** The logo faint in the middle of the page, its size and how visible it is (%). */
  watermark?: boolean;
  wmSize?: "small" | "medium" | "large";
  wmOpacity?: number;
  /** Another font for the sheet (see REPORT_FONTS). */
  font?: "plex" | "cairo" | "tajawal" | "naskh" | "amiri";
  /** The document number as a barcode (the invoice). */
  barcode?: boolean;
  /** Few lines: the table grows to fill the page (how much), and a ruled notes box in the space left. */
  fill?: "light" | "medium" | "full";
  fillNotes?: boolean;
  /** Invoices: free items counted in the totals box (otherwise only «مجاني» on their line). */
  freeTotals?: boolean;
  /** The totals box's rows: the free items taken off (default «خصم المجاني»), the discount on the paid
   *  items (default «خصم المدفوع»). */
  freeLabel?: string;
  discLabel?: string;
  /** The lab's phone on an invoice: hidden (default), shown, or only when it has one. */
  phone?: "off" | "on" | "auto";
  /** Invoices: the columns and their order; a free quantity as a line, a column or «10 + 2»; the discount column's form. */
  cols?: import("@/lib/invoice-cols").ColPick[];
  freeShow?: "line" | "column" | "plus";
  discShow?: "auto" | "amount" | "pct" | "both" | "net";
  /** The total in words; page numbers when printed; the narrow 80 mm receipt instead of the sheet. */
  words?: boolean;
  pageNumbers?: boolean;
  receipt?: boolean;
  /** «الطباعة في صفحة واحدة»: a sheet a little too long is drawn smaller to stay on one page (on unless
   *  switched off), and the printer's safety margin in mm (what it cannot print, or adds itself). */
  fitPage?: boolean;
  safeMm?: number;
}
const FONT_FAMILY: Record<NonNullable<PrintExtras["font"]>, string> = {
  plex: "var(--font-sans)", cairo: '"Cairo", var(--font-sans)', tajawal: '"Tajawal", var(--font-sans)',
  naskh: '"Noto Naskh Arabic", var(--font-sans)', amiri: '"Amiri", var(--font-sans)',
};
const WM_SIZE = { small: 240, medium: 360, large: 520 } as const;
const MM = 3.78; // px per mm on the 794px-wide A4 sheet

/**
 * The printed A4 page every document shares (invoice, financial report,
 * authorization letter): the company letterhead on top, the footer lines at the
 * bottom, all shaped by Settings. Fixed light colours so the paper looks the
 * same whatever the screen theme; captured as-is for the PDF.
 */
export function DocSheet({
  s,
  title,
  meta,
  children,
  id = "doc-sheet",
  x = {},
  code,
  corner,
  minHeight = 1123,
}: {
  s: AppSettings;
  title: string;
  meta?: [string, ReactNode][];
  children: ReactNode;
  id?: string;
  x?: PrintExtras;
  /** The document's number, drawn as a barcode beside the title when `x.barcode`. */
  code?: string;
  /** Shown in the sheet's top-left corner (an invoice's number and date). */
  corner?: [string, ReactNode][];
  /** The sheet's height on screen: a full A4 (1123), or half of one across for a receipt voucher (559). */
  minHeight?: number;
}) {
  const base = (13 * s.fontScale) / 100;
  const sheet: CSSProperties = {
    width: 794,
    minHeight,
    background: "#ffffff",
    color: "#1f2937",
    fontSize: base,
    lineHeight: 1.6,
    display: "flex",
    flexDirection: "column",
    fontFamily: FONT_FAMILY[x.font ?? "plex"] ?? FONT_FAMILY.plex,
    boxSizing: "border-box",
    position: "relative",
  };
  const justify = s.logoPosition === "center" ? "center" : s.logoPosition === "left" ? "flex-end" : "flex-start";
  const showLogo = s.showLogo && !!s.logo;
  const info = s.infoPosition ?? "follow";
  // The number and date in the top-left corner of the header — unless the logo or the company's details
  // sit on the left there (or the paper is pre-printed): then at the left end of the title row.
  const leftBusy = info === "follow" ? s.logoPosition === "left" && s.showLogo && !!s.logo : (s.logoPosition === "left" && s.showLogo && !!s.logo) || info === "left";
  const hasCorner = !!corner?.length;
  const cornerInHeader = hasCorner && !x.prePrinted && !leftBusy;
  const cornerEl = hasCorner ? (
    <div data-testid="doc-corner" data-place={cornerInHeader ? "header" : "title"} style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: base * 0.95, textAlign: "left", lineHeight: 1.5 }}>
      {corner!.map(([k, v]) => (
        <div key={k} style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
          <span style={{ color: "#6b7280" }}>{k}:</span>
          <span style={{ fontWeight: 700 }} dir="ltr">{v}</span>
        </div>
      ))}
    </div>
  ) : null;
  // The logo as chosen in Settings: its height, and plain / rounded / a circle / framed.
  const size = s.logoSize ?? 72, shape = s.logoShape ?? "plain";
  const logoEl = showLogo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={s.logo} alt="" data-testid="doc-logo" data-shape={shape} style={{
      height: size, maxWidth: shape === "circle" ? size : size * 2.4, width: shape === "circle" ? size : undefined, objectFit: shape === "circle" ? "cover" : "contain",
      borderRadius: shape === "circle" ? "50%" : shape === "rounded" ? Math.round(size / 6) : shape === "framed" ? 10 : undefined,
      border: shape === "framed" || shape === "circle" ? `1.5px solid ${s.accentColor}` : undefined, padding: shape === "framed" ? 5 : undefined, background: shape === "plain" ? undefined : "#fff",
    }} />
  ) : null;
  const infoEl = (
    <>
      <div style={{ fontSize: base * 1.7, fontWeight: 800, color: s.primaryColor, lineHeight: 1.3 }}>{s.companyName}</div>
      {s.companyNameEn && <div dir="ltr" style={{ fontSize: base * 1.05, fontWeight: 600, color: "#6b7280", textAlign: "inherit" }}>{s.companyNameEn}</div>}
      {s.tagline && <div style={{ color: "#4b5563" }}>{s.tagline}</div>}
    </>
  );

  return (
    <div id={id} dir="rtl" style={sheet} className="doc-sheet mx-auto shadow-[var(--shadow-pop)] print:shadow-none" data-page-numbers={x.pageNumbers || undefined}>
      {/* Page numbers on a long document («صفحة 1 من 2»), in the page's own bottom margin; the table's
          header repeats on each page. */}
      {x.pageNumbers && <style>{`@media print { @page { margin: 0 0 8mm 0; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 9pt; color: #6b7280; } } .doc-sheet { min-height: 288mm !important; } thead { display: table-header-group; } tr { break-inside: avoid; } }`}</style>}
      {minHeight === 1123 && <PrintFit fit={x.fitPage !== false} safeMm={x.safeMm ?? 3} pageMm={x.pageNumbers ? 289 : 297} />}
      {x.watermark && s.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.logo} alt="" data-testid="doc-watermark" style={{ position: "absolute", top: "50%", left: "50%", width: WM_SIZE[x.wmSize ?? "medium"], maxHeight: WM_SIZE[x.wmSize ?? "medium"], objectFit: "contain", transform: "translate(-50%, -50%)", opacity: (x.wmOpacity ?? 6) / 100, pointerEvents: "none" }} />
      )}
      {x.prePrinted ? <div data-testid="doc-preprinted" style={{ height: (x.prePrintedTop ?? 45) * MM }} /> : (<>
      <div style={{ height: 8, background: s.primaryColor }} />
      <header style={{ padding: "22px 36px 14px", borderBottom: `2px solid ${s.accentColor}`, position: "relative" }}>
        {cornerInHeader && <div style={{ position: "absolute", top: 18, left: 36, zIndex: 1 }}>{cornerEl}</div>}
        {info === "follow" ? (
          // The name and details with the logo: beside it (right / left), or under it (center).
          <div style={{ display: "flex", alignItems: "center", gap: 16, justifyContent: justify, flexDirection: s.logoPosition === "center" ? "column" : "row", textAlign: s.logoPosition === "center" ? "center" : "right" }}>
            {logoEl}
            <div style={{ flex: s.logoPosition === "center" ? undefined : 1, ...(cornerInHeader && s.logoPosition !== "center" ? { marginInlineEnd: 190 } : {}) }}>{infoEl}</div>
          </div>
        ) : (
          // The logo and the details each on their own side (right · center · left); on the same side, the
          // logo above the details.
          <div data-testid="doc-header-zones" style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 16 }}>
            {(["right", "center", "left"] as const).map((z) => (
              <div key={z} data-zone={z} style={{ display: "flex", flexDirection: "column", alignItems: z === "right" ? "flex-start" : z === "left" ? "flex-end" : "center", textAlign: z === "center" ? "center" : z, gap: 8 }}>
                {s.logoPosition === z && logoEl}
                {info === z && <div>{infoEl}</div>}
              </div>
            ))}
          </div>
        )}
        {s.headerText && (
          <div style={{ marginTop: 8, whiteSpace: "pre-line", color: "#4b5563", fontSize: base * 0.92, textAlign: (info === "follow" ? s.logoPosition : info) === "center" ? "center" : (info === "follow" ? "right" : info) }}>
            {s.headerText}
          </div>
        )}
      </header>
      </>)}

      <div style={{ padding: "18px 36px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div
          style={{
            fontSize: base * 1.35,
            fontWeight: 800,
            color: s.primaryColor,
            borderInlineStart: `5px solid ${s.accentColor}`,
            paddingInlineStart: 10,
          }}
        >
          {title}
        </div>
        {(hasCorner && !cornerInHeader) || (x.barcode && code) ? (
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {hasCorner && !cornerInHeader && cornerEl}
            {x.barcode && code && <Barcode text={code} className="doc-barcode" />}
          </div>
        ) : null}
        {x.barcode && code && <style>{`.doc-sheet .doc-barcode svg{height:34px;width:auto;display:block}`}</style>}
      </div>

      {meta && meta.length > 0 && (
        <div
          style={{
            margin: "12px 36px 0",
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: "4px 24px",
            border: "1px solid #e5e7eb",
            borderRadius: 10,
            padding: "10px 14px",
            background: "#f9fafb",
          }}
        >
          {meta.map(([k, v]) => (
            <div key={k} style={{ display: "flex", gap: 6 }}>
              <span style={{ color: "#6b7280" }}>{k}:</span>
              <span style={{ fontWeight: 600 }}>{v}</span>
            </div>
          ))}
        </div>
      )}

      <main style={{ padding: "16px 36px", flex: 1 }}>{children}</main>

      {x.qr && (
        <div data-testid="doc-qr" data-qr={x.qr} style={{ padding: "0 36px 10px", display: "flex", alignItems: "center", gap: 10, justifyContent: "flex-end" }}>
          {x.qrCaption && <div style={{ color: "#6b7280", fontSize: base * 0.85, maxWidth: 160, textAlign: "left" }}>{x.qrCaption}</div>}
          <QrCode text={x.qr} logo={x.qrLogo && s.logo ? s.logo : undefined} className="qr-img" />
          <style>{`.doc-sheet .qr-img{width:78px;height:78px;image-rendering:pixelated}`}</style>
        </div>
      )}
      {x.prePrinted ? <div style={{ height: (x.prePrintedBottom ?? 25) * MM }} /> : (<>
      <footer style={{ padding: "10px 36px 14px", borderTop: "1px solid #e5e7eb", color: "#6b7280", fontSize: base * 0.85, textAlign: "center" }}>
        {s.footerText && <div style={{ whiteSpace: "pre-line", marginBottom: 4 }}>{s.footerText}</div>}
        <div>{[s.address, s.phone, s.email].filter(Boolean).join("  •  ")}</div>
      </footer>
      <div style={{ height: 6, background: s.primaryColor }} />
      </>)}
    </div>
  );
}

/** The signature and stamp area at the end of a document. */
export function SignatureBlock({ s, left }: { s: AppSettings; left?: ReactNode }) {
  const showSig = s.showSignature;
  const showStamp = s.showStamp && !!s.stamp;
  if (!showSig && !showStamp && !left) return null;
  return (
    <div style={{ marginTop: 36, display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 24 }}>
      <div style={{ minWidth: 200, textAlign: "center" }}>
        {showSig && (
          <>
            {s.signature ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.signature} alt="" style={{ height: 60, margin: "0 auto", objectFit: "contain" }} />
            ) : (
              <div style={{ height: 60 }} />
            )}
            <div style={{ borderTop: "1px solid #9ca3af", paddingTop: 4, fontWeight: 700 }}>{s.signatureName || "التوقيع"}</div>
            {s.signatureTitle && <div style={{ color: "#6b7280" }}>{s.signatureTitle}</div>}
          </>
        )}
      </div>
      {showStamp && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.stamp} alt="" style={{ height: 110, objectFit: "contain", opacity: 0.9 }} />
      )}
      <div style={{ minWidth: 200, textAlign: "center" }}>{left}</div>
    </div>
  );
}

export const th: CSSProperties = { padding: "7px 8px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" };
export const td: CSSProperties = { padding: "6px 8px", borderBottom: "1px solid #eef0f3", verticalAlign: "top" };
