/**
 * The shape of the Settings (company identity + report customizer), shared by the
 * server (storage) and the browser (the live preview in Settings).
 */

export type ImageKind = "logo" | "signature" | "stamp";

export interface AppSettings {
  // ── Identity ──
  companyName: string;
  companyNameEn: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  /** Images as data URLs ("" → none). */
  logo: string;
  signature: string;
  stamp: string;

  // ── Header & footer printed on every document ──
  headerText: string;
  footerText: string;

  // ── Titles & terms ──
  invoiceTitle: string;
  reportTitle: string;
  terms: string;

  // ── Authorization letter ──
  letterTitle: string;
  letterBody: string;
  letterClosing: string;

  // ── Look ──
  primaryColor: string;
  accentColor: string;
  fontScale: number; // % (90–120)
  logoPosition: "right" | "center" | "left";
  /** The logo's height in the header (px). */
  logoSize: number;
  /** How the logo is drawn: as it is, rounded corners, a circle, or in a frame. */
  logoShape: "plain" | "rounded" | "circle" | "framed";
  /** The company's name and details: with the logo («follow»), or on a side of their own. */
  infoPosition: "follow" | "right" | "center" | "left";

  // ── What shows on the invoice ──
  showLogo: boolean;
  showDevice: boolean;
  showDiscount: boolean;
  showNotes: boolean;
  showTerms: boolean;
  showSignature: boolean;
  showStamp: boolean;
  signatureName: string;
  signatureTitle: string;

  // ── Sharing ──
  countryCode: string;
  shareMessage: string;
}

export const DEFAULT_LETTER_BODY =
  "نخوّل بموجب هذا الكتاب السيد/ة {name} {title_line}{id_line} بمراجعة {recipient} لاستلام المنتجات المذكورة أدناه نيابةً عنّا، ويكون توقيعه على الاستلام ملزماً لنا.";

export const DEFAULT_SETTINGS: AppSettings = {
  companyName: "شركة سبير للتجهيزات التجميلية",
  companyNameEn: "Spir Laboratory Supplies",
  tagline: "عناية بالبشرة، مكياج، ملابس — توصيل لكل المحافظات",
  address: "",
  phone: "",
  email: "",
  logo: "",
  signature: "",
  stamp: "",
  headerText: "",
  footerText: "",
  invoiceTitle: "فاتورة مبيعات",
  reportTitle: "كشف الحسابات والأرباح",
  terms: "البضاعة المباعة لا تُرد ولا تُستبدل إلا بعيب مصنعي.\nيرجى فحص المنتجات عند الاستلام.",
  letterTitle: "كتاب تخويل",
  letterBody: DEFAULT_LETTER_BODY,
  letterClosing: "مع التقدير والاحترام",
  primaryColor: "#0f766e",
  accentColor: "#c9a227",
  fontScale: 100,
  logoPosition: "right",
  logoSize: 72,
  logoShape: "plain",
  infoPosition: "follow",
  showLogo: true,
  showDevice: true,
  showDiscount: true,
  showNotes: true,
  showTerms: true,
  showSignature: true,
  showStamp: true,
  signatureName: "",
  signatureTitle: "منظم الحسابات",
  countryCode: "964",
  shareMessage: "مرحباً، مرفق {document} من {company}.",
};

const HEX = /^#[0-9a-f]{6}$/i;
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** A saved or sent value made safe (unknown fields dropped, bad values back to `base`). */
export function cleanSettings(v: Record<string, unknown>, base: AppSettings = DEFAULT_SETTINGS): AppSettings {
  const has = (k: keyof AppSettings) => v[k] !== undefined;
  const str = (k: keyof AppSettings, max: number) => (has(k) ? text(v[k], max) : (base[k] as string));
  const bool = (k: keyof AppSettings) => (has(k) ? v[k] === true || v[k] === "on" || v[k] === "1" : (base[k] as boolean));
  const color = (k: keyof AppSettings) => (has(k) && HEX.test(String(v[k])) ? String(v[k]).toLowerCase() : (base[k] as string));
  const scale = Number(v.fontScale);
  const pos = String(v.logoPosition);
  return {
    companyName: str("companyName", 120),
    companyNameEn: str("companyNameEn", 120),
    tagline: str("tagline", 200),
    address: str("address", 200),
    phone: str("phone", 80),
    email: str("email", 120),
    logo: base.logo,
    signature: base.signature,
    stamp: base.stamp,
    headerText: str("headerText", 600),
    footerText: str("footerText", 600),
    invoiceTitle: str("invoiceTitle", 80),
    reportTitle: str("reportTitle", 80),
    terms: str("terms", 1500),
    letterTitle: str("letterTitle", 80),
    letterBody: str("letterBody", 2000),
    letterClosing: str("letterClosing", 200),
    primaryColor: color("primaryColor"),
    accentColor: color("accentColor"),
    fontScale: has("fontScale") && Number.isFinite(scale) ? Math.max(90, Math.min(120, Math.round(scale))) : base.fontScale,
    logoPosition: has("logoPosition") && (pos === "right" || pos === "center" || pos === "left") ? pos : base.logoPosition,
    logoSize: has("logoSize") && Number.isFinite(Number(v.logoSize)) ? Math.max(40, Math.min(150, Math.round(Number(v.logoSize)))) : base.logoSize,
    logoShape: has("logoShape") && ["plain", "rounded", "circle", "framed"].includes(String(v.logoShape)) ? (String(v.logoShape) as AppSettings["logoShape"]) : base.logoShape,
    infoPosition: has("infoPosition") && ["follow", "right", "center", "left"].includes(String(v.infoPosition)) ? (String(v.infoPosition) as AppSettings["infoPosition"]) : base.infoPosition,
    showLogo: bool("showLogo"),
    showDevice: bool("showDevice"),
    showDiscount: bool("showDiscount"),
    showNotes: bool("showNotes"),
    showTerms: bool("showTerms"),
    showSignature: bool("showSignature"),
    showStamp: bool("showStamp"),
    signatureName: str("signatureName", 80),
    // The old default «المدير المفوّض» becomes «منظم الحسابات» (a title the company typed is kept).
    signatureTitle: ((t) => (/^المدير المفو[ّ]?ض$/.test(t.trim()) ? "منظم الحسابات" : t))(str("signatureTitle", 120)),
    countryCode: has("countryCode") ? text(v.countryCode, 4).replace(/\D/g, "") || base.countryCode : base.countryCode,
    shareMessage: str("shareMessage", 300),
  };
}

/** Fill the {placeholders} of a template. */
export function fillTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
