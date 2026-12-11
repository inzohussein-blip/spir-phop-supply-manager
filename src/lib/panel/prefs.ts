import "server-only";
import { cache } from "react";
import { query } from "@/lib/db";
import { cleanCols, DEFAULT_COLS, type ColPick } from "@/lib/invoice-cols";

/**
 * The admin panel's own options (Settings): credit days, trash days, the stock and reports options
 * (expiry warning, stocktake reminder, reorder cover), the sales reps and their commission, and the
 * defaults for a lab's device (warranty, maintenance). Kept in lab_settings under "panel", in the
 * request's own database.
 */
export interface PanelPrefs {
  creditDays: number;
  trashDays: number;
  expiryWarnDays: number;
  stocktakeEveryDays: number;
  reorderCoverDays: number;
  reps: string[];
  repRates: Record<string, number>;
  commissionBase: "net" | "profit";
  serviceWarnDays: number;
  warrantyMonths: number;
  serviceMonths: number;
  /** A new authorization letter is valid this many days (0: no end), starts from this governorate, carries a check code. */
  letterValidDays: number;
  letterFromGov: string;
  letterQr: boolean;
  /** The panel backs itself up every this many hours (0: never), keeping the last this many. */
  autoBackupHours: number;
  autoBackupKeep: number;
  /** The printed invoice: the expiry and lot columns (off unless chosen), the lab's previous debt under the totals. */
  invoiceLots: boolean;
  invoicePrevDebt: boolean;
  /** Free items in the totals box (off: «مجاني» on their line only). */
  invoiceFreeTotals: boolean;
  /** The lab's phone on the printed invoice: hidden (default), shown, or only when it has one. */
  invoicePhone: "off" | "on" | "auto";
  /** The printed invoice like the sales station's: its columns and their order, how free items and the
   *  discount print, the amount in words, page numbers, and the paper (A4, A5, an 80 mm receipt). */
  invoiceCols: ColPick[];
  freeShow: "line" | "column" | "plus";
  discShow: "auto" | "amount" | "pct" | "both" | "net";
  printWords: boolean;
  pageNumbers: boolean;
  invoicePaper: "A4" | "A5" | "80mm";
  /** Receiving: suggest the sale price from a margin (%) when it is the first; a sale price below
   *  the purchase price (receiving and the point of sale): warn, or refuse. */
  suggestMargin: boolean;
  defaultMargin: number;
  belowCostPolicy: "warn" | "block";
  /** The point of sale asks before taking stock from an expired batch. */
  warnExpiredSale: boolean;
}
export const PANEL_DEFAULTS: PanelPrefs = {
  creditDays: 30, trashDays: 30, expiryWarnDays: 60, stocktakeEveryDays: 30, reorderCoverDays: 30,
  reps: [], repRates: {}, commissionBase: "net", serviceWarnDays: 14, warrantyMonths: 12, serviceMonths: 6,
  letterValidDays: 7, letterFromGov: "", letterQr: true, autoBackupHours: 24, autoBackupKeep: 7, invoiceLots: false, invoicePrevDebt: true, invoiceFreeTotals: false, invoicePhone: "off",
  invoiceCols: DEFAULT_COLS, freeShow: "line", discShow: "auto", printWords: false, pageNumbers: false, invoicePaper: "A4",
  suggestMargin: true, defaultMargin: 25, belowCostPolicy: "warn", warnExpiredSale: true,
};

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
export const cleanPanelPrefs = (v: Partial<Record<keyof PanelPrefs, unknown>>): PanelPrefs => {
  const reps = Array.isArray(v.reps) ? [...new Set(v.reps.map((x) => String(x).trim().slice(0, 80)).filter(Boolean))].slice(0, 50) : [];
  const rates = v.repRates && typeof v.repRates === "object" ? v.repRates as Record<string, unknown> : {};
  return {
    creditDays: clamp(v.creditDays, 0, 365, PANEL_DEFAULTS.creditDays),
    trashDays: clamp(v.trashDays, 0, 365, PANEL_DEFAULTS.trashDays),
    expiryWarnDays: clamp(v.expiryWarnDays, 1, 365, PANEL_DEFAULTS.expiryWarnDays),
    stocktakeEveryDays: clamp(v.stocktakeEveryDays, 0, 365, PANEL_DEFAULTS.stocktakeEveryDays),
    reorderCoverDays: clamp(v.reorderCoverDays, 7, 180, PANEL_DEFAULTS.reorderCoverDays),
    reps,
    repRates: Object.fromEntries(reps.map((r) => [r, Math.min(100, Math.max(0, Number(rates[r]) || 0))])),
    commissionBase: v.commissionBase === "profit" ? "profit" : "net",
    serviceWarnDays: clamp(v.serviceWarnDays, 1, 90, PANEL_DEFAULTS.serviceWarnDays),
    warrantyMonths: clamp(v.warrantyMonths, 0, 120, PANEL_DEFAULTS.warrantyMonths),
    serviceMonths: clamp(v.serviceMonths, 0, 60, PANEL_DEFAULTS.serviceMonths),
    letterValidDays: clamp(v.letterValidDays, 0, 365, PANEL_DEFAULTS.letterValidDays),
    letterFromGov: typeof v.letterFromGov === "string" ? v.letterFromGov.slice(0, 40) : "",
    letterQr: v.letterQr !== false,
    autoBackupHours: clamp(v.autoBackupHours, 0, 168, PANEL_DEFAULTS.autoBackupHours),
    autoBackupKeep: clamp(v.autoBackupKeep, 1, 30, PANEL_DEFAULTS.autoBackupKeep),
    invoiceLots: v.invoiceLots === true,
    invoicePrevDebt: v.invoicePrevDebt !== false,
    invoiceFreeTotals: v.invoiceFreeTotals === true,
    invoicePhone: v.invoicePhone === "on" || v.invoicePhone === "auto" ? v.invoicePhone : "off",
    invoiceCols: cleanCols(v.invoiceCols),
    freeShow: v.freeShow === "column" || v.freeShow === "plus" ? v.freeShow : "line",
    discShow: (["amount", "pct", "both", "net"] as const).find((x) => x === v.discShow) ?? "auto",
    printWords: v.printWords === true,
    pageNumbers: v.pageNumbers === true,
    invoicePaper: v.invoicePaper === "A5" || v.invoicePaper === "80mm" ? v.invoicePaper : "A4",
    suggestMargin: v.suggestMargin !== false,
    defaultMargin: clamp(v.defaultMargin, 0, 1000, PANEL_DEFAULTS.defaultMargin),
    belowCostPolicy: v.belowCostPolicy === "block" ? "block" : "warn",
    warnExpiredSale: v.warnExpiredSale !== false,
  };
};

export const getPanelPrefs = cache(async (): Promise<PanelPrefs> => {
  try {
    const r = await query<{ value: string }>(`select value from lab_settings where key = 'panel'`);
    return cleanPanelPrefs(JSON.parse(r[0]?.value || "{}"));
  } catch {
    return PANEL_DEFAULTS;
  }
});

export async function savePanelPrefs(v: Partial<Record<keyof PanelPrefs, unknown>>): Promise<PanelPrefs> {
  const next = cleanPanelPrefs({ ...(await getPanelPrefs()), ...v });
  await query(
    `create table if not exists lab_settings (key text primary key, value text not null default '', updated_at timestamptz not null default now())`
  );
  await query(
    `insert into lab_settings (key, value, updated_at) values ('panel', $1, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(next)]
  );
  return next;
}
