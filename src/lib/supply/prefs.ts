"use client";

/**
 * The sales station's extended settings (محطة البيع ← الإعدادات), beyond the report customizer:
 * the order-board options, the sales representatives, how the printed invoice looks (table,
 * QR code, watermark, pre-printed paper, A4/A5) and the custom side-menu pages. Kept in the
 * browser store under "station.prefs.v1" / "station.pages.v1" (backed up and synced with the
 * rest of the station).
 */

import { readLS, writeLS, newId } from "@/lib/local/util";
import type { PrintExtras } from "@/components/docs/DocSheet";
import { cleanCols, DEFAULT_COLS, type ColPick } from "@/lib/invoice-cols";

export type TableLayout = "striped" | "lines" | "grid" | "plain";
export type Density = "compact" | "normal" | "relaxed";
import type { Paper } from "@/lib/paper";
export type { Paper };
export { paperCss } from "@/lib/paper";
export type QrContent = "contact" | "maps" | "custom";
export type ReportFont = "plex" | "cairo" | "tajawal" | "naskh" | "amiri";
export type WmSize = "small" | "medium" | "large";
export type LabelSize = "50x25" | "60x40" | "100x50";
export type FillLevel = "light" | "medium" | "full";

export interface StationPrefs {
  // ── Order board («شاشة البيع») ──
  /** Device groups fold under their title (a search opens them all). */
  collapseGroups: boolean;
  /** Stock left shown on each item tile. */
  showStock: boolean;
  /** Items with no stock are hidden from the item picker. */
  hideOutOfStock: boolean;
  /** Ask before printing an invoice that has an item priced at zero (not marked Free). */
  warnZeroPrice: boolean;
  /** The invoice takes today's date by itself (no date field on the board); off: the date is typed. */
  autoDate: boolean;
  /** The order board shows each line's cost and profit, and the invoice's profit (on screen only). */
  boardCost: boolean;
  /** The invoice's time printed next to its date. */
  printTime: boolean;
  /** Paper the board opens with. */
  defaultPaper: Paper;
  /** A wide «طباعة» button under the invoice lines (besides the one on top). */
  boardPrintButton: boolean;
  /** A WhatsApp button next to it: saves, makes the invoice's PDF and sends it to the lab. */
  boardWhatsApp: boolean;
  /** A small «PDF» button between them: saves, then downloads the invoice's PDF. */
  boardPdf: boolean;
  /** The price this lab paid last time, under each line on the board. */
  lastPrice: boolean;
  /** Saved invoices: delivered / not delivered, with a filter and delivering several at once. */
  deliveryStatus: boolean;
  /** A «ملصق الطرد» button on the invoice: the lab, the invoice number as a barcode, the date. */
  packLabel: boolean;
  labelSize: LabelSize;
  labelCopies: number;
  /** Sales representatives offered on the board (empty: the field is hidden). */
  reps: string[];

  // ── Printed invoice: table ──
  tableLayout: TableLayout;
  density: Density;
  /** Header row filled with the main colour, or light. */
  headerFilled: boolean;
  showRep: boolean;

  // ── Printed invoice: QR code at the bottom ──
  qrOn: boolean;
  qrContent: QrContent;
  /** Maps link (qrContent "maps") or any text/link (qrContent "custom"). */
  qrText: string;
  qrCaption: string;
  qrLogo: boolean;

  // ── Printed invoice: extra print options ──
  /** Paper already printed with the letterhead: header and footer are left blank. */
  prePrinted: boolean;
  /** Space kept at the top / bottom of pre-printed paper, in mm. */
  prePrintedTop: number;
  prePrintedBottom: number;
  /** The logo faint in the middle of the page. */
  watermark: boolean;
  wmSize: WmSize;
  /** How visible the watermark is, in % (6 = as before). */
  wmOpacity: number;
  /** Another font for the printed documents (embedded, works offline). */
  reportFont: ReportFont;
  /** The invoice number as a barcode in the header box. */
  invoiceBarcode: boolean;
  /** An invoice with few items: its table grows to fill the page. */
  fillPage: boolean;
  fillLevel: FillLevel;
  /** A ruled «ملاحظات» box in the space left under the totals. */
  fillNotes: boolean;

  // ── The receipt voucher («سند قبض»): its own form; the letterhead, font and colours are the invoice's ──
  /** Half an A4 sheet (A5 across, the usual receipt), a full A4, or A5 upright. */
  receiptPaper: "A5L" | "A4" | "A5";
  receiptTitle: string;
  receiptWords: boolean;
  /** «الطلب السابق» and «الطلب الحالي»: the lab's balance before and after this payment. */
  receiptBalances: boolean;
  receiptTime: boolean;
  receiptMethod: boolean;
  /** The signature lines: the receiver (with his name), and a second one («المحاسب», empty: none). */
  receiptSign1: string;
  receiptSign2: string;

  // ── Backup ──
  /** Remind to download a backup after this many days (0: never). */
  backupReminderDays: number;
  /** Invoices in the trash are deleted for good after this many days (0: kept until deleted). */
  trashDays: number;

  // ── Features («الميزات» — each can be switched off) ──
  /** Credit sales, payments, lab balances, statements, overdue alerts. */
  credit: boolean;
  /** Days to pay a credit invoice (its due date). */
  creditDays: number;
  /** Quotations that turn into invoices. */
  quotes: boolean;
  quoteValidDays: number;
  /** Partial returns from an invoice. */
  returns: boolean;
  /** Special prices per lab. */
  labPrices: boolean;
  /** Promotions (buy N, get M free). */
  promos: boolean;
  /** Sales reps' commission. */
  commissions: boolean;
  /** Commission on the net sales or on the profit. */
  commissionBase: "net" | "profit";
  /** Commission % per rep (name → %). */
  repRates: Record<string, number>;
  /** Purchases received into the sales station's stock. */
  purchasesLink: boolean;
  /** Batches (lot numbers) with expiry dates, sold first-expiring-first. */
  lots: boolean;
  /** Batch and expiry printed under each item on the invoice. */
  invoiceLots: boolean;
  /** Under the invoice's totals: what the lab owed before it, and the whole it now owes. */
  printPrevDebt: boolean;
  /** Free items in the invoice's totals box (at their price, off again as a discount); off: shown as «مجاني» on their line only. */
  freeInTotals: boolean;
  /** «الطباعة في صفحة واحدة»: a sheet a little too long is drawn smaller; the printer's safety margin (mm). */
  fitPage: boolean;
  printSafeMm: number;
  /** The totals box's row for the free items' value taken off («خصم المجاني», «كلفة المواد المجانية»…). */
  freeDiscLabel: string;
  /** Its row for the discount on the paid items, a percentage or an amount («خصم المدفوع», «الخصم»…). */
  discLabel: string;
  /** The lab's phone on the printed invoice: hidden (default), shown, or only when the lab has one. */
  invoicePhone: "off" | "on" | "auto";
  /** A line's discount on the sales board starts as an amount (default) or a percentage — both remain. */
  discountKind: "amount" | "pct";
  /** Choosing an item already on the invoice adds one to it (off: takes it off, as before). */
  mergeRepeat: boolean;
  /** How a line's free quantity is typed: its own narrow column beside the quantity (default), a small
   *  🎁 button, «10+2» in the quantity, under the line's triangle, or the old row under every line. */
  freeInput: "button" | "plus" | "column" | "fold" | "row";
  /** The most discount a line may carry (%, 0: no limit), and what happens over it: a warning, or
   *  refused unless the signed-in employee may change prices. */
  maxDiscountPct: number;
  discountCapPolicy: "warn" | "block";
  /** The printed invoice: its total in words, page numbers on long invoices, and the net rounded down. */
  printWords: boolean;
  pageNumbers: boolean;
  roundTo: 0 | 250 | 500 | 1000;
  /** A summary bar under the lines: items, quantity, free, discounts (and the profit when shown). */
  lineSummary: boolean;
  /** The printed invoice's columns and their order. */
  invoiceCols: ColPick[];
  /** A free quantity on the print: its own line (as before), its own column, or «10 + 2» in the quantity. */
  freeShow: "line" | "column" | "plus";
  /** The discount column: as typed (as before), the amount, the percentage, both, or the price after it. */
  discShow: "auto" | "amount" | "pct" | "both" | "net";
  /** «إدخال مخزني»: suggest a new item's sale price from a default margin (%). */
  suggestMargin: boolean;
  defaultMargin: number;
  /** A sale price below the purchase price: warn, or refuse to save. */
  belowCostPolicy: "warn" | "block";
  /** Ask before a sale takes stock from an expired batch. */
  warnExpiredSale: boolean;
  /** A sale's cost from its batches' purchase cost (otherwise the item's weighted average). */
  lotCost: boolean;
  /** Warn about batches / items expiring within this many days. */
  expiryWarnDays: number;
  /** Stocktaking, and a reminder every N days (0: no reminder). */
  stocktake: boolean;
  stocktakeEveryDays: number;
  /** The stocktake sheet's extra columns: a row per batch, expiry, received, the sales (date and
   *  to whom), the remaining's value at the sale price, the cost. */
  countLots: boolean;
  countExpiry: boolean;
  countReceived: boolean;
  countSaleDetails: boolean;
  countValue: boolean;
  countCost: boolean;
  /** Reorder suggestions (purchase orders from the shortages). */
  reorder: boolean;
  /** Stock to cover this many days of sales when reordering. */
  reorderCoverDays: number;
  /** «اللوحة العامة» (in «الحسابات والإحصائيات») and which parts it shows. */
  dashboard: boolean;
  dashParts: Record<DashPart, boolean>;
  /** The board's layout version: 2 = the lighter board (a few parts and «يحتاج انتباهك»). */
  dashV: number;
  /** The deeper reports (accounts station) and which parts they show. */
  analysis: boolean;
  analysisParts: Record<AnalysisPart, boolean>;
  /** Pictures (logo, signature, stamp, device guide) travel between the company's devices. */
  mediaSync: boolean;
  /** The labs' devices: installation, warranty, maintenance schedule and fault reports. */
  service: boolean;
  /** Remind of maintenance due within this many days. */
  serviceWarnDays: number;
  /** Defaults for a newly registered device (months). */
  warrantyMonths: number;
  serviceMonths: number;
  /** When each lab will need its reagents again, from how often it buys them. */
  forecast: boolean;
  /** Show labs expected to need an item within this many days. */
  forecastDays: number;
  /** Orders of an item a lab needs before it is forecast. */
  forecastMinOrders: number;
  /** Reps take orders on their phones (the rep page) and send them to the station. */
  repOrders: boolean;
  /** «المواد والأسعار» in the sales station (off: hidden there for privacy — switched from the purchasing station). */
  stationItems: boolean;
  /** «كتب التخويل» (merged into the sales station from its own station). */
  letters: boolean;
  /** Staff sign in with a PIN; each has permissions, and what they do is logged. */
  staffLock: boolean;
  /** Lock the station after this many idle minutes (0: never). */
  lockMinutes: number;
}

export type DashPart = "attention" | "kpis" | "trend" | "today" | "collections" | "debts" | "lowStock" | "expiry" | "quotes" | "stocktake" | "service" | "forecast" | "repOrders" | "purchases" | "roster" | "letters" | "topItems" | "recent" | "shortcuts";
export const DASH_PARTS: [DashPart, string][] = [
  ["attention", "يحتاج انتباهك (النواقص، المنتهي، المتأخرات، العروض، الجرد، الأعطال، طلبات المندوبين)"],
  ["kpis", "أرقام الشهر مقارنة بالشهر السابق"], ["trend", "مبيعات آخر 14 يوماً"], ["today", "مبيعات اليوم"], ["collections", "مقبوضات اليوم"], ["debts", "الديون والمتأخرات"], ["lowStock", "النواقص"],
  ["expiry", "قرب انتهاء الصلاحية"], ["quotes", "عروض الأسعار المفتوحة"], ["stocktake", "موعد الجرد"],
  ["service", "الصيانة والأعطال"], ["forecast", "مختبرات ستحتاج مواد"], ["repOrders", "طلبات المندوبين"],
  ["purchases", "المشتريات والمورّدون"], ["roster", "الكادر اليوم"], ["letters", "كتب التخويل"], ["topItems", "الأكثر مبيعاً هذا الشهر"], ["recent", "آخر الفواتير"], ["shortcuts", "اختصارات المحطات"],
];
/** What the board shows at first: the month, today, money in, debts, what needs attention, shortcuts. */
export const BOARD_DEFAULT: DashPart[] = ["attention", "kpis", "today", "collections", "debts", "shortcuts"];
export type AnalysisPart = "items" | "labs" | "devices" | "compare" | "top" | "aging" | "reps";
export const ANALYSIS_PARTS: [AnalysisPart, string][] = [
  ["items", "ربحية كل مادة"], ["labs", "ربحية كل مختبر"], ["devices", "حسب الجهاز"], ["compare", "مقارنة الفترات"],
  ["top", "الأكثر مبيعاً"], ["aging", "أعمار الديون"], ["reps", "المندوبون والعمولات"],
];

export const DEFAULT_PREFS: StationPrefs = {
  collapseGroups: false,
  showStock: true,
  hideOutOfStock: false,
  warnZeroPrice: true,
  autoDate: true,
  boardCost: true,
  printTime: true,
  defaultPaper: "A4",
  boardPrintButton: true,
  boardWhatsApp: true,
  boardPdf: false,
  lastPrice: true,
  deliveryStatus: false,
  packLabel: false,
  labelSize: "60x40",
  labelCopies: 1,
  reps: [],
  tableLayout: "striped",
  density: "normal",
  headerFilled: true,
  showRep: true,
  qrOn: false,
  qrContent: "contact",
  qrText: "",
  qrCaption: "امسح الرمز للتواصل معنا",
  qrLogo: true,
  prePrinted: false,
  prePrintedTop: 45,
  prePrintedBottom: 25,
  watermark: false,
  wmSize: "medium",
  wmOpacity: 6,
  reportFont: "plex",
  invoiceBarcode: false,
  fillPage: false,
  fillLevel: "medium",
  fillNotes: false,
  receiptPaper: "A5L",
  receiptTitle: "سند قبض",
  receiptWords: true,
  receiptBalances: true,
  receiptTime: true,
  receiptMethod: true,
  receiptSign1: "المستلم",
  receiptSign2: "",
  backupReminderDays: 7,
  trashDays: 30,
  credit: true,
  creditDays: 30,
  quotes: true,
  quoteValidDays: 15,
  returns: true,
  labPrices: true,
  promos: true,
  commissions: true,
  commissionBase: "net",
  repRates: {},
  purchasesLink: true,
  lots: true,
  invoiceLots: false,
  suggestMargin: true,
  defaultMargin: 25,
  belowCostPolicy: "warn",
  warnExpiredSale: true,
  lotCost: false,
  printPrevDebt: true,
  freeInTotals: false,
  fitPage: true,
  printSafeMm: 3,
  freeDiscLabel: "خصم المجاني",
  discLabel: "خصم المدفوع",
  invoicePhone: "off",
  discountKind: "amount",
  mergeRepeat: false,
  lineSummary: false,
  printWords: false,
  pageNumbers: false,
  roundTo: 0,
  maxDiscountPct: 0,
  discountCapPolicy: "warn",
  freeInput: "column",
  invoiceCols: DEFAULT_COLS,
  freeShow: "line",
  discShow: "auto",
  expiryWarnDays: 60,
  stocktake: true,
  stocktakeEveryDays: 30,
  countLots: true,
  countExpiry: false,
  countReceived: false,
  countSaleDetails: false,
  countValue: false,
  countCost: false,
  reorder: true,
  reorderCoverDays: 30,
  dashboard: true,
  dashParts: Object.fromEntries(DASH_PARTS.map(([k]) => [k, BOARD_DEFAULT.includes(k)])) as Record<DashPart, boolean>,
  dashV: 2,
  analysis: true,
  analysisParts: Object.fromEntries(ANALYSIS_PARTS.map(([k]) => [k, true])) as Record<AnalysisPart, boolean>,
  mediaSync: true,
  service: true,
  serviceWarnDays: 14,
  warrantyMonths: 12,
  serviceMonths: 6,
  forecast: true,
  forecastDays: 7,
  forecastMinOrders: 2,
  repOrders: true,
  stationItems: false,
  letters: true,
  staffLock: false,
  lockMinutes: 10,
};

/** Fonts for the printed documents (embedded with the app, so they print offline). */
export const REPORT_FONTS: [ReportFont, string, string][] = [
  ["plex", "IBM Plex (خط التطبيق)", "var(--font-sans)"],
  ["cairo", "Cairo", '"Cairo", var(--font-sans)'],
  ["tajawal", "Tajawal", '"Tajawal", var(--font-sans)'],
  ["naskh", "Noto Naskh (نسخ)", '"Noto Naskh Arabic", var(--font-sans)'],
  ["amiri", "Amiri (أميري)", '"Amiri", var(--font-sans)'],
];
export const LABEL_SIZES: Record<LabelSize, { w: number; h: number; label: string }> = {
  "50x25": { w: 50, h: 25, label: "50 × 25 مم" },
  "60x40": { w: 60, h: 40, label: "60 × 40 مم (الأكثر شيوعاً للطرود)" },
  "100x50": { w: 100, h: 50, label: "100 × 50 مم (كرتونة)" },
};

const K_PREFS = "station.prefs.v1";
const K_PAGES = "station.pages.v1";

const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok.includes(v as T) ? (v as T) : d);
const clampN = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

/** Saved preferences, completed with the defaults and cleaned. */
export function getPrefs(): StationPrefs {
  const raw = readLS<Partial<StationPrefs>>(K_PREFS, {});
  const s = { ...DEFAULT_PREFS, ...raw };
  const b = (k: keyof StationPrefs) => (typeof s[k] === "boolean" ? (s[k] as boolean) : (DEFAULT_PREFS[k] as boolean));
  return {
    collapseGroups: b("collapseGroups"),
    showStock: b("showStock"),
    hideOutOfStock: b("hideOutOfStock"),
    warnZeroPrice: b("warnZeroPrice"),
    autoDate: b("autoDate"),
    boardCost: b("boardCost"),
    printTime: b("printTime"),
    defaultPaper: pick(s.defaultPaper, ["A4", "A5", "80mm"] as const, "A4"),
    boardPrintButton: b("boardPrintButton"),
    boardWhatsApp: b("boardWhatsApp"),
    boardPdf: b("boardPdf"),
    lastPrice: b("lastPrice"),
    deliveryStatus: b("deliveryStatus"),
    packLabel: b("packLabel"),
    labelSize: pick(s.labelSize, ["50x25", "60x40", "100x50"] as const, "60x40"),
    labelCopies: clampN(s.labelCopies, 1, 10, 1),
    reps: Array.isArray(s.reps) ? s.reps.map((x) => String(x).trim().slice(0, 80)).filter(Boolean).slice(0, 50) : [],
    tableLayout: pick(s.tableLayout, ["striped", "lines", "grid", "plain"] as const, "striped"),
    density: pick(s.density, ["compact", "normal", "relaxed"] as const, "normal"),
    headerFilled: b("headerFilled"),
    showRep: b("showRep"),
    qrOn: b("qrOn"),
    qrContent: pick(s.qrContent, ["contact", "maps", "custom"] as const, "contact"),
    qrText: String(s.qrText ?? "").slice(0, 500),
    qrCaption: String(s.qrCaption ?? "").slice(0, 80),
    qrLogo: b("qrLogo"),
    prePrinted: b("prePrinted"),
    prePrintedTop: clampN(s.prePrintedTop, 0, 120, DEFAULT_PREFS.prePrintedTop),
    prePrintedBottom: clampN(s.prePrintedBottom, 0, 80, DEFAULT_PREFS.prePrintedBottom),
    watermark: b("watermark"),
    wmSize: pick(s.wmSize, ["small", "medium", "large"] as const, "medium"),
    wmOpacity: clampN(s.wmOpacity, 2, 20, 6),
    reportFont: pick(s.reportFont, ["plex", "cairo", "tajawal", "naskh", "amiri"] as const, "plex"),
    invoiceBarcode: b("invoiceBarcode"),
    fillPage: b("fillPage"),
    fillLevel: pick(s.fillLevel, ["light", "medium", "full"] as const, "medium"),
    fillNotes: b("fillNotes"),
    receiptPaper: pick(s.receiptPaper, ["A5L", "A4", "A5"] as const, "A5L"),
    receiptTitle: String(s.receiptTitle ?? DEFAULT_PREFS.receiptTitle).slice(0, 40) || DEFAULT_PREFS.receiptTitle,
    receiptWords: b("receiptWords"),
    receiptBalances: b("receiptBalances"),
    receiptTime: b("receiptTime"),
    receiptMethod: b("receiptMethod"),
    receiptSign1: String(s.receiptSign1 ?? DEFAULT_PREFS.receiptSign1).slice(0, 40),
    receiptSign2: String(s.receiptSign2 ?? "").slice(0, 40),
    backupReminderDays: clampN(s.backupReminderDays, 0, 90, DEFAULT_PREFS.backupReminderDays),
    trashDays: clampN(s.trashDays, 0, 365, DEFAULT_PREFS.trashDays),
    credit: b("credit"),
    creditDays: clampN(s.creditDays, 0, 365, DEFAULT_PREFS.creditDays),
    quotes: b("quotes"),
    quoteValidDays: clampN(s.quoteValidDays, 1, 180, DEFAULT_PREFS.quoteValidDays),
    returns: b("returns"),
    labPrices: b("labPrices"),
    promos: b("promos"),
    commissions: b("commissions"),
    commissionBase: pick(s.commissionBase, ["net", "profit"] as const, "net"),
    repRates: Object.fromEntries(Object.entries(s.repRates && typeof s.repRates === "object" ? s.repRates : {})
      .map(([k, v]) => [String(k).slice(0, 80), Math.min(100, Math.max(0, Number(v) || 0))])),
    purchasesLink: b("purchasesLink"),
    lots: b("lots"),
    invoiceLots: b("invoiceLots"),
    suggestMargin: b("suggestMargin"),
    defaultMargin: clampN(s.defaultMargin, 0, 1000, DEFAULT_PREFS.defaultMargin),
    belowCostPolicy: pick(s.belowCostPolicy, ["warn", "block"] as const, "warn"),
    warnExpiredSale: b("warnExpiredSale"),
    lotCost: b("lotCost"),
    printPrevDebt: b("printPrevDebt"),
    freeInTotals: b("freeInTotals"),
    fitPage: b("fitPage"),
    printSafeMm: clampN(s.printSafeMm, 0, 30, 3),
    // «المبلغ المخصوم» was the first default: it gives way to the new one.
    freeDiscLabel: (String(s.freeDiscLabel ?? "").trim().slice(0, 40).replace(/^المبلغ المخصوم$/, "")) || "خصم المجاني",
    discLabel: String(s.discLabel ?? "").trim().slice(0, 40) || "خصم المدفوع",
    invoicePhone: pick(s.invoicePhone, ["off", "on", "auto"] as const, "off"),
    discountKind: pick(s.discountKind, ["amount", "pct"] as const, "amount"),
    mergeRepeat: b("mergeRepeat"),
    lineSummary: b("lineSummary"),
    printWords: b("printWords"),
    pageNumbers: b("pageNumbers"),
    roundTo: ([0, 250, 500, 1000] as const).find((v) => v === Number(s.roundTo)) ?? 0,
    maxDiscountPct: clampN(s.maxDiscountPct, 0, 100, 0),
    discountCapPolicy: pick(s.discountCapPolicy, ["warn", "block"] as const, "warn"),
    freeInput: pick(s.freeInput, ["button", "plus", "column", "fold", "row"] as const, "column"),
    invoiceCols: cleanCols(s.invoiceCols),
    freeShow: pick(s.freeShow, ["line", "column", "plus"] as const, "line"),
    discShow: pick(s.discShow, ["auto", "amount", "pct", "both", "net"] as const, "auto"),
    expiryWarnDays: clampN(s.expiryWarnDays, 1, 365, DEFAULT_PREFS.expiryWarnDays),
    stocktake: b("stocktake"),
    stocktakeEveryDays: clampN(s.stocktakeEveryDays, 0, 365, DEFAULT_PREFS.stocktakeEveryDays),
    countLots: b("countLots"),
    countExpiry: b("countExpiry"),
    countReceived: b("countReceived"),
    countSaleDetails: b("countSaleDetails"),
    countValue: b("countValue"),
    countCost: b("countCost"),
    reorder: b("reorder"),
    reorderCoverDays: clampN(s.reorderCoverDays, 7, 180, DEFAULT_PREFS.reorderCoverDays),
    dashboard: b("dashboard"),
    // Boards saved before the lighter one (no version) start again from its few parts, once.
    dashParts: Object.fromEntries(DASH_PARTS.map(([k]) => [k, raw.dashV === 2 && typeof s.dashParts?.[k] === "boolean" ? s.dashParts[k] : BOARD_DEFAULT.includes(k)])) as Record<DashPart, boolean>,
    dashV: 2,
    analysis: b("analysis"),
    analysisParts: Object.fromEntries(ANALYSIS_PARTS.map(([k]) => [k, s.analysisParts?.[k] !== false])) as Record<AnalysisPart, boolean>,
    mediaSync: b("mediaSync"),
    service: b("service"),
    serviceWarnDays: clampN(s.serviceWarnDays, 1, 90, DEFAULT_PREFS.serviceWarnDays),
    warrantyMonths: clampN(s.warrantyMonths, 0, 120, DEFAULT_PREFS.warrantyMonths),
    serviceMonths: clampN(s.serviceMonths, 0, 60, DEFAULT_PREFS.serviceMonths),
    forecast: b("forecast"),
    forecastDays: clampN(s.forecastDays, 1, 60, DEFAULT_PREFS.forecastDays),
    forecastMinOrders: clampN(s.forecastMinOrders, 2, 12, DEFAULT_PREFS.forecastMinOrders),
    repOrders: b("repOrders"),
    stationItems: b("stationItems"),
    letters: b("letters"),
    staffLock: b("staffLock"),
    lockMinutes: clampN(s.lockMinutes, 0, 240, DEFAULT_PREFS.lockMinutes),
  };
}
export function savePrefs(patch: Partial<StationPrefs>): boolean {
  return writeLS(K_PREFS, { ...getPrefs(), ...patch });
}
export function resetPrefs(): boolean {
  return writeLS(K_PREFS, DEFAULT_PREFS);
}

/** What the invoice's QR code holds (empty: no code). */
export function qrPayload(p: StationPrefs, company: { name: string; phone: string; address: string }): string {
  if (!p.qrOn) return "";
  if (p.qrContent === "maps" || p.qrContent === "custom") return p.qrText.trim();
  return [company.name, company.phone && `هاتف: ${company.phone}`, company.address && `العنوان: ${company.address}`].filter(Boolean).join("\n");
}

// ── Custom side-menu pages («واجهات مخصّصة») ─────────────────────────────────
export interface StationPage { id: string; title: string; content: string }
export const getPages = () => readLS<StationPage[]>(K_PAGES, []);
export const savePages = (pages: StationPage[]) => writeLS(K_PAGES, pages);
export function addPage(title: string): StationPage {
  const p: StationPage = { id: newId(), title: title.trim().slice(0, 60), content: "" };
  savePages([...getPages(), p]);
  return p;
}

/** The receipt voucher's own options (its letterhead, font and colours come from printExtras). */
export const voucherOptions = (p: StationPrefs) => ({
  paper: p.receiptPaper, title: p.receiptTitle, words: p.receiptWords, balances: p.receiptBalances, time: p.receiptTime, method: p.receiptMethod, sign1: p.receiptSign1, sign2: p.receiptSign2,
});
export const RECEIPT_PAPERS: [StationPrefs["receiptPaper"], string][] = [["A5L", "نصف A4 (بالعرض)"], ["A4", "A4 كاملة"], ["A5", "A5 طولية"]];
export const PAPERS: [Paper, string][] = [["A4", "A4"], ["A5", "A5"], ["80mm", "إيصال 80 ملم"]];

/** The invoice sheet's print options from the station's settings. */
export function printExtras(p: StationPrefs, company: { companyName: string; phone: string; address: string }): PrintExtras {
  return {
    layout: p.tableLayout, density: p.density, headerFilled: p.headerFilled,
    qr: qrPayload(p, { name: company.companyName, phone: company.phone, address: company.address }), qrCaption: p.qrCaption, qrLogo: p.qrLogo,
    prePrinted: p.prePrinted, prePrintedTop: p.prePrintedTop, prePrintedBottom: p.prePrintedBottom, watermark: p.watermark,
    wmSize: p.wmSize, wmOpacity: p.wmOpacity, font: p.reportFont, barcode: p.invoiceBarcode,
    fill: p.fillPage ? p.fillLevel : undefined, fillNotes: p.fillPage && p.fillNotes,
    freeTotals: p.freeInTotals, freeLabel: p.freeDiscLabel, discLabel: p.discLabel, fitPage: p.fitPage, safeMm: p.printSafeMm,
    phone: p.invoicePhone,
    cols: p.invoiceCols, freeShow: p.freeShow, discShow: p.discShow,
    words: p.printWords, pageNumbers: p.pageNumbers, receipt: p.defaultPaper === "80mm",
  };
}
