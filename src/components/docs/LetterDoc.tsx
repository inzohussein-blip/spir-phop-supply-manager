import type { CSSProperties } from "react";
import { fillTemplate, type AppSettings } from "@/lib/settings-shared";
import { DocSheet, SignatureBlock, th, td } from "./DocSheet";

/** One item the bearer receives or carries: what, how many, its serial number. */
export interface LetterItem { desc: string; qty: number; unit?: string | null; serial?: string | null }

export interface LetterData {
  letter_no: string;
  letter_date: string;
  recipient: string;
  authorized_name: string;
  authorized_id: string | null;
  authorized_title: string | null;
  /** Older letters: one item per line (newer ones use `items`). */
  materials: string | null;
  notes: string | null;
  // ── The letters station's fuller letter (as in Spir-Margin); all optional ──
  items?: LetterItem[];
  valid_from?: string | null;
  valid_to?: string | null;
  from_gov?: string | null;
  to_gov?: string | null;
  destination?: string | null;
  purpose?: string | null;
  phone?: string | null;
  driver?: string | null;
  vehicle?: string | null;
  plate?: string | null;
  /** A cancelled letter says so across the page, so a stale copy cannot be shown as current. */
  status?: "issued" | "cancelled";
}

/** Where the letter stands today: in force, past its validity, or cancelled. */
export function letterState(l: LetterData, today: string): "valid" | "expired" | "cancelled" {
  if (l.status === "cancelled") return "cancelled";
  return l.valid_to && l.valid_to < today ? "expired" : "valid";
}
export const LETTER_STATE_LABEL = { valid: "ساري", expired: "منتهي", cancelled: "ملغى" } as const;

/** A date kept left-to-right inside the Arabic sentence (else 2026-01-15 shows as 15-01-2026). */
const ltr = (d: string) => `\u2066${d}\u2069`;
const validityLine = (l: LetterData) =>
  l.valid_from && l.valid_to ? `ويسري هذا التخويل من ${ltr(l.valid_from)} ولغاية ${ltr(l.valid_to)}` : l.valid_to ? `ويسري هذا التخويل لغاية ${ltr(l.valid_to)}` : "";
const routeLine = (l: LetterData) =>
  [l.from_gov && l.to_gov ? `من محافظة ${l.from_gov} إلى محافظة ${l.to_gov}` : "", l.destination ? `إلى ${l.destination}` : "", l.purpose ? `لغرض ${l.purpose}` : ""].filter(Boolean).join("، ");

/** The body text with the letter's details filled into the template (the letters station's settings). */
export function letterText(s: AppSettings, l: LetterData): string {
  return fillTemplate(s.letterBody, {
    name: l.authorized_name,
    recipient: l.recipient,
    id: l.authorized_id ?? "",
    title: l.authorized_title ?? "",
    title_line: l.authorized_title ? `(${l.authorized_title}) ` : "",
    id_line: l.authorized_id ? `حامل الهوية المرقمة (${l.authorized_id})` : "",
    company: s.companyName,
    date: ltr(l.letter_date),
    number: ltr(l.letter_no),
    from: l.from_gov ?? "",
    to: l.to_gov ?? "",
    destination: l.destination ?? "",
    purpose: l.purpose ?? "",
    valid_from: l.valid_from ? ltr(l.valid_from) : "",
    valid_to: l.valid_to ? ltr(l.valid_to) : "",
    route_line: routeLine(l),
    validity_line: validityLine(l),
  }).replace(/\s+/g, " ").replace(/\s+([،.])/g, "$1").trim();
}

/** The authorization letter (كتاب تخويل) on the company letterhead: to whom, the subject, one
 *  sentence of what is authorised (and where, and until when), the bearer and vehicle, the items,
 *  the signature, and a code to check it is genuine. */
export function LetterDoc({ s, letter, qr, qrUrl }: { s: AppSettings; letter: LetterData; qr?: boolean; qrUrl?: string }) {
  const items = letter.items?.filter((i) => i.desc.trim()) ?? [];
  const materials = items.length ? [] : (letter.materials ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const text = letterText(s, letter);
  // A custom text without the route / validity placeholders still states them.
  const extra = [!/\{route_line\}|\{from\}|\{destination\}/.test(s.letterBody) && routeLine(letter), !/\{validity_line\}|\{valid_to\}/.test(s.letterBody) && validityLine(letter)].filter(Boolean).join("، ");
  const bearer: [string, string | null | undefined][] = [
    ["الاسم", letter.authorized_name], ["رقم الهوية", letter.authorized_id], ["الصفة", letter.authorized_title], ["الهاتف", letter.phone],
    ["السائق", letter.driver], ["المركبة", letter.vehicle], ["رقم اللوحة", letter.plate],
  ];
  const shownBearer = bearer.filter(([, v]) => v && String(v).trim());
  const cancelled = letter.status === "cancelled";
  const meta: [string, string][] = [["العدد", letter.letter_no], ["التاريخ", letter.letter_date]];
  if (letter.valid_to) meta.push(["صالح لغاية", letter.valid_to]);
  const box: CSSProperties = { marginTop: 14, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px 16px", border: "1px solid #e5e7eb", background: "#f9fafb", borderRadius: 8, padding: "10px 14px" };
  return (
    <DocSheet s={s} title={s.letterTitle} meta={meta} x={qr && !cancelled ? { qr: qrUrl || `${s.letterTitle} ${letter.letter_no} | ${letter.letter_date} | ${letter.authorized_name}${letter.valid_to ? ` | ${letter.valid_to}` : ""} | ${s.companyName}`, qrCaption: qrUrl ? "امسح الرمز للتحقق من صحة الكتاب" : "للتحقق من صحة الكتاب" } : {}}>
      {cancelled && (
        <div aria-hidden data-testid="letter-cancelled" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", zIndex: 5 }}>
          <span style={{ transform: "rotate(-30deg)", fontSize: 120, fontWeight: 900, color: "rgba(220,38,38,0.16)", letterSpacing: 8 }}>ملغى</span>
        </div>
      )}
      <div style={{ fontSize: "1.08em", lineHeight: 2 }}>
        <div style={{ fontWeight: 800, marginTop: 8 }}>إلى / {letter.recipient}</div>
        <div style={{ fontWeight: 700, margin: "6px 0 14px", textAlign: "center" }}>
          م/ <span style={{ textDecoration: "underline" }}>{s.letterTitle}</span>
        </div>
        <div style={{ marginBottom: 10 }}>تحية طيبة…</div>
        <p style={{ textAlign: "justify", margin: 0 }}>{text}{extra ? ` ${extra}.` : ""}</p>

        {shownBearer.length > 1 && (
          <div style={box} data-testid="letter-bearer">
            {shownBearer.map(([k, v]) => (
              <div key={k}><div style={{ fontSize: "0.78em", color: "#6b7280" }}>{k}</div><div style={{ fontWeight: 700 }}>{v}</div></div>
            ))}
          </div>
        )}

        {items.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 700, color: s.primaryColor }}>المواد والأجهزة:</div>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 4, fontSize: "0.92em" }} data-testid="letter-items">
              <thead><tr style={{ background: `${s.primaryColor}14` }}><th style={{ ...th, width: 30 }}>#</th><th style={th}>المادة / الجهاز</th><th style={th}>الرقم التسلسلي</th><th style={{ ...th, textAlign: "center" }}>الكمية</th></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}><td style={td}>{i + 1}</td><td style={{ ...td, fontWeight: 600 }}>{it.desc}</td><td style={td} dir="ltr">{it.serial || "—"}</td><td style={{ ...td, textAlign: "center" }}>{it.qty} {it.unit ?? ""}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {materials.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 700, color: s.primaryColor }}>المواد المطلوب استلامها:</div>
            <ol style={{ margin: "4px 0 0", paddingInlineStart: 24 }}>{materials.map((m, i) => <li key={i}>{m}</li>)}</ol>
          </div>
        )}

        {letter.notes && <div style={{ marginTop: 12, whiteSpace: "pre-line", color: "#4b5563" }}>{letter.notes}</div>}
        <div style={{ marginTop: 20 }}>{s.letterClosing}</div>
      </div>
      <SignatureBlock
        s={s}
        left={
          <div style={{ color: "#6b7280" }}>
            توقيع المخوَّل
            <div style={{ height: 50, borderBottom: "1px solid #9ca3af" }} />
            <div>{letter.authorized_name}</div>
          </div>
        }
      />
    </DocSheet>
  );
}
