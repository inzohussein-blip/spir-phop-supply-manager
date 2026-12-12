"use client";

/**
 * «الطلبات أونلاين»: the shop's customer orders and where each one is on its way.
 *
 * An order is one of three kinds:
 *  - «من المخزن» (stock): the products the page has on its shelves (the sales station's items);
 *  - «من مورّد» (supplier): products bought for the customer from an online supplier (Amazon,
 *    SHEIN, AliExpress, Alibaba, Olive Young…), priced from the supplier's price in its currency;
 *  - «سلة برابط» (link): the customer sends a cart / product link and the page buys it for them.
 *
 * Its stages follow the goods: new → confirmed (deposit) → ordered from the supplier → shipped →
 * arrived at the warehouse → ready → with the courier → delivered and collected (or returned).
 * Stock orders skip the supplier stages.
 *
 * The orders tie into the rest of the stations on this device:
 *  - products that arrive from a supplier enter the shared stock (lib/supply/store receiveStock),
 *    under the section «طلبات خارجية», at their landed cost;
 *  - when an order leaves with the courier it becomes a credit invoice at the sales station (its
 *    deposit paid on it), so the accounts, debts and reports count it like any sale;
 *  - when the courier brings the money, the rest is recorded as a payment on that invoice;
 *  - a returned or cancelled order cancels its invoice (the goods go back to the stock).
 *
 * Everything is kept under "orders.*" on this device (synced with the company's other computers
 * like every station).
 */

import { readLS, writeLS, newId, todayYmd } from "@/lib/local/util";
import {
  getItems, getSales, getPayments, ensureLab, ensureStockItem, receiveStock, createSale, cancelSale, addPayment, saleRef,
} from "@/lib/supply/store";

// ── Types ────────────────────────────────────────────────────────────────────
export type OrderSource = "stock" | "supplier" | "link";
export type OrderStatus = "new" | "confirmed" | "ordered" | "shipped" | "arrived" | "ready" | "out" | "delivered" | "returned" | "cancelled";
export type Channel = "instagram" | "facebook" | "tiktok" | "whatsapp" | "telegram" | "site" | "shop" | "other";

export interface Platform {
  id: string;
  name: string;
  /** Where it ships from (shown only). */
  country: string;
  /** The currency its prices are in (USD, CNY, KRW, TRY, AED, EUR, GBP, SAR, IQD). */
  currency: string;
  url?: string;
  /** International shipping to the warehouse, as a share of the goods' price (%). */
  shipPct: number;
  /** International shipping per piece, in dinars (on top of the share). */
  shipFlat: number;
  /** Customs and clearing (%), on the goods' price. */
  customsPct: number;
  /** Usual days from the order to the warehouse. */
  days: number;
  notes?: string;
  active: boolean;
}

export interface OrderLine {
  id: string;
  /** From the stock (a sales-station item), or bought from a supplier / a link. */
  kind: "stock" | "ext";
  itemId?: string;
  name: string;
  url?: string;
  platformId?: string;
  /** Size, colour, shade… as the customer chose. */
  options?: string;
  qty: number;
  /** The supplier's price of one piece, in its currency. */
  foreignPrice?: number;
  currency?: string;
  /** The exchange rate used (1 unit = rate dinars). */
  rate?: number;
  /** What one piece costs the page, in dinars (landed: price × rate + shipping + customs). */
  unitCost: number;
  /** What the customer pays for one piece, in dinars. */
  unitPrice: number;
  /** A supplier product's expiry date (skincare…): its batch enters the stock with it. */
  expiry?: string;
}

export interface OrderEvent { status: OrderStatus; at: number; note?: string; /** The customer was told on WhatsApp. */ notified?: number }

export interface Order {
  id: string;
  no: number;
  ref: string;
  created_at: number;
  updated_at: number;
  date: string;
  source: OrderSource;
  channel: Channel;
  customer: { labId?: string; name: string; phone: string; city: string; address: string };
  lines: OrderLine[];
  /** The cart link the customer sent («سلة برابط»). */
  cartUrl?: string;
  /** Sum of the lines (dinars). */
  itemsTotal: number;
  /** Delivery inside Iraq charged to the customer. */
  deliveryFee: number;
  discount: number;
  /** What the customer pays in all: items − discount + delivery. */
  total: number;
  costTotal: number;
  /** Paid in advance (عربون). */
  deposit: number;
  status: OrderStatus;
  history: OrderEvent[];
  /** The supplier's order number and the shipment's tracking number. */
  supplierRef?: string;
  tracking?: string;
  /** Expected at the warehouse (YYYY-MM-DD). */
  eta?: string;
  courierId?: string;
  /** The courier's own number for the parcel. */
  courierRef?: string;
  /** The courier brought the money (delivered and collected). */
  collected?: boolean;
  collected_at?: number;
  /** The courier's fee for this parcel (paid by the page to the courier). */
  courierFee?: number;
  /** The sales-station invoice made when the order left with the courier. */
  saleId?: string;
  /** Stock received for its supplier lines (so it is never received twice). */
  received?: boolean;
  notes: string;
  /** Came from the online shop page: its id there (status changes are sent back). */
  shopId?: string;
  /** The courier settlement that closed it (its cash handed over, or its return fee paid). */
  settledId?: string;
}

export interface Courier { id: string; name: string; phone: string; feeBaghdad: number; feeOther: number; notes: string; active: boolean }

export interface OrdersSettings {
  /** Profit added on the landed cost of a supplier product (%). */
  marginPct: number;
  /** Prices rounded up to this step (dinars). */
  roundTo: number;
  /** Deposit asked on supplier / link orders (% of the total). */
  depositPct: number;
  /** Delivery charged to the customer: Baghdad / other governorates. */
  deliveryBaghdad: number;
  deliveryOther: number;
  /** The city the shop delivers from («بغداد»): the cheaper delivery fee. */
  homeCity: string;
  /** Exchange rates: 1 unit of the currency = this many dinars. */
  rates: Record<string, number>;
  rates_at?: number;
  /** The WhatsApp message for each stage (empty: the default one). */
  messages: Partial<Record<OrderStatus, string>>;
}

/** A courier handing over the cash of its delivered parcels (less its fees, and the fees of returns). */
export interface Settlement {
  id: string;
  courierId: string;
  courierName: string;
  at: number;
  date: string;
  orderIds: string[];
  refs: string[];
  /** Cash of the delivered parcels (what the customers paid on delivery). */
  cod: number;
  /** The courier's fees on those parcels. */
  fees: number;
  /** The courier's fees on returned parcels (paid even though nothing was sold). */
  returnFees: number;
  /** What the courier should hand over: cod − fees − returnFees. */
  expected: number;
  /** What was actually handed over. */
  received: number;
  note?: string;
}

// ── Stages ───────────────────────────────────────────────────────────────────
export const STAGES: { id: OrderStatus; label: string; hint: string; ext?: boolean; tone: string }[] = [
  { id: "new", label: "جديد", hint: "وصل الطلب ولم يُؤكَّد بعد", tone: "bg-sky-100 text-sky-800" },
  { id: "confirmed", label: "مؤكَّد", hint: "أكّد الزبون (ودفع العربون إن طُلب)", tone: "bg-indigo-100 text-indigo-800" },
  { id: "ordered", label: "طُلب من المورّد", hint: "اشتُري من الموقع (رقم طلب المورّد)", ext: true, tone: "bg-violet-100 text-violet-800" },
  { id: "shipped", label: "في الشحن", hint: "شحنه المورّد (رقم التتبع)", ext: true, tone: "bg-fuchsia-100 text-fuchsia-800" },
  { id: "arrived", label: "وصل المستودع", hint: "استُلم في المستودع ودخل المخزن", ext: true, tone: "bg-amber-100 text-amber-800" },
  { id: "ready", label: "جاهز للتوصيل", hint: "مغلّف وينتظر شركة التوصيل", tone: "bg-orange-100 text-orange-800" },
  { id: "out", label: "مع المندوب", hint: "خرج مع شركة التوصيل — صار فاتورة", tone: "bg-teal-100 text-teal-800" },
  { id: "delivered", label: "تم التسليم", hint: "استلمه الزبون", tone: "bg-emerald-100 text-emerald-800" },
  { id: "returned", label: "راجع", hint: "رفضه الزبون أو لم يُسلَّم — عاد للمخزن", tone: "bg-red-100 text-red-700" },
  { id: "cancelled", label: "ملغى", hint: "أُلغي الطلب", tone: "bg-gray-200 text-gray-700" },
];
export const stageOf = (s: OrderStatus) => STAGES.find((x) => x.id === s)!;
export const SOURCES: Record<OrderSource, { label: string; hint: string }> = {
  stock: { label: "من المخزن", hint: "منتجات موجودة عند البيج" },
  supplier: { label: "من مورّد", hint: "أمازون، شي إن، علي بابا…" },
  link: { label: "سلة برابط", hint: "رابط سلة أو منتج يرسله الزبون" },
};
export const CHANNELS: Record<Channel, string> = {
  instagram: "إنستغرام", facebook: "فيسبوك", tiktok: "تيك توك", whatsapp: "واتساب", telegram: "تيليغرام", site: "الموقع", shop: "صفحة الطلب", other: "أخرى",
};
export const CURRENCIES: { code: string; label: string }[] = [
  { code: "USD", label: "دولار أمريكي" }, { code: "CNY", label: "يوان صيني" }, { code: "KRW", label: "وون كوري" },
  { code: "TRY", label: "ليرة تركية" }, { code: "AED", label: "درهم إماراتي" }, { code: "SAR", label: "ريال سعودي" },
  { code: "EUR", label: "يورو" }, { code: "GBP", label: "جنيه إسترليني" }, { code: "JPY", label: "ين ياباني" }, { code: "IQD", label: "دينار عراقي" },
];
/**
 * About how many units of each currency one US dollar buys (AED and SAR are pegged; the others move
 * and are only a starting point). The shop knows its dollar rate in dinars (the market rate it buys
 * at), and the other currencies follow from it.
 */
export const PER_USD: Record<string, number> = { USD: 1, CNY: 7.1, KRW: 1400, TRY: 43, AED: 3.6725, SAR: 3.75, EUR: 0.86, GBP: 0.75, JPY: 150 };
/** Every currency's rate in dinars from the dollar's (rounded sensibly: whole dinars, or 2 decimals below 10). */
export function ratesFromUsd(usd: number): Record<string, number> {
  const out: Record<string, number> = { IQD: 1 };
  for (const [k, per] of Object.entries(PER_USD)) { const v = usd / per; out[k] = v >= 10 ? Math.round(v) : Math.round(v * 100) / 100; }
  return out;
}
/** The market dollar in Iraq is usually 1,600–1,700 dinars (the central bank's 1,520–1,560 is not what a shop buys at). */
export const DEFAULT_RATES: Record<string, number> = ratesFromUsd(1650);
/** After this many days the rates are shown as old (the market dollar moves every day). */
export const RATES_OLD_DAYS = 3;
/** Days since the rates were last saved (null: never saved — still the defaults). */
export const ratesAge = (s: Pick<OrdersSettings, "rates_at">, now = Date.now()) => (s.rates_at ? Math.floor((now - s.rates_at) / 86_400_000) : null);

/** A number typed by hand: Arabic digits (١٦٥٠), thousands separators (1,650 / ١٬٦٥٠) and the Arabic decimal comma (١٢٫٥) are read too. */
export function parseNum(v: unknown): number {
  const t = String(v ?? "").trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".").replace(/[,٬\s]/g, "");
  const n = Number(t);
  return t && Number.isFinite(n) ? n : NaN;
}

/** The next stages an order can move to from where it is. */
export function nextStages(o: Pick<Order, "status" | "source">): OrderStatus[] {
  const ext = o.source !== "stock";
  const flow: OrderStatus[] = ext ? ["new", "confirmed", "ordered", "shipped", "arrived", "ready", "out", "delivered"] : ["new", "confirmed", "ready", "out", "delivered"];
  if (o.status === "cancelled" || o.status === "returned" || o.status === "delivered") return [];
  const i = flow.indexOf(o.status);
  const next = i >= 0 && i < flow.length - 1 ? [flow[i + 1]] : [];
  return o.status === "out" ? [...next, "returned"] : [...next, "cancelled"];
}
/** Stages an order of this kind passes through (for its progress bar). */
export const flowOf = (source: OrderSource): OrderStatus[] =>
  source === "stock" ? ["new", "confirmed", "ready", "out", "delivered"] : ["new", "confirmed", "ordered", "shipped", "arrived", "ready", "out", "delivered"];

// ── Storage ──────────────────────────────────────────────────────────────────
export const OK = {
  orders: "orders.orders.v1",
  platforms: "orders.platforms.v1",
  couriers: "orders.couriers.v1",
  settings: "orders.settings.v1",
  counter: "orders.counter.v1",
  shop: "orders.shop.v1",
  photos: "orders.photos.v1",
  settlements: "orders.settlements.v1",
};

const DEFAULT_PLATFORMS: Omit<Platform, "id">[] = [
  { name: "Amazon", country: "أمريكا", currency: "USD", url: "https://www.amazon.com", shipPct: 15, shipFlat: 3000, customsPct: 5, days: 14, active: true },
  { name: "SHEIN", country: "الصين", currency: "USD", url: "https://www.shein.com", shipPct: 10, shipFlat: 2000, customsPct: 0, days: 12, active: true },
  { name: "AliExpress", country: "الصين", currency: "USD", url: "https://www.aliexpress.com", shipPct: 10, shipFlat: 2000, customsPct: 0, days: 18, active: true },
  { name: "Alibaba", country: "الصين", currency: "USD", url: "https://www.alibaba.com", shipPct: 20, shipFlat: 1000, customsPct: 5, days: 25, active: true },
  { name: "Temu", country: "الصين", currency: "USD", url: "https://www.temu.com", shipPct: 10, shipFlat: 2000, customsPct: 0, days: 14, active: true },
  { name: "Taobao", country: "الصين", currency: "CNY", url: "https://www.taobao.com", shipPct: 20, shipFlat: 2000, customsPct: 0, days: 20, active: true },
  { name: "Olive Young", country: "كوريا", currency: "USD", url: "https://global.oliveyoung.com", shipPct: 12, shipFlat: 3000, customsPct: 0, days: 12, active: true },
  { name: "YesStyle", country: "كوريا", currency: "USD", url: "https://www.yesstyle.com", shipPct: 12, shipFlat: 3000, customsPct: 0, days: 15, active: true },
  { name: "Stylevana", country: "كوريا", currency: "USD", url: "https://www.stylevana.com", shipPct: 12, shipFlat: 3000, customsPct: 0, days: 15, active: true },
  { name: "iHerb", country: "أمريكا", currency: "USD", url: "https://www.iherb.com", shipPct: 10, shipFlat: 3000, customsPct: 0, days: 10, active: true },
  { name: "Trendyol", country: "تركيا", currency: "TRY", url: "https://www.trendyol.com", shipPct: 12, shipFlat: 2500, customsPct: 0, days: 10, active: true },
  { name: "Noon", country: "الإمارات", currency: "AED", url: "https://www.noon.com", shipPct: 8, shipFlat: 2500, customsPct: 0, days: 7, active: true },
  { name: "Namshi", country: "الإمارات", currency: "AED", url: "https://www.namshi.com", shipPct: 8, shipFlat: 2500, customsPct: 0, days: 7, active: true },
];

export const DEFAULT_ORDERS_SETTINGS: OrdersSettings = {
  marginPct: 25, roundTo: 250, depositPct: 50, deliveryBaghdad: 5000, deliveryOther: 7000, homeCity: "بغداد", rates: { ...DEFAULT_RATES }, messages: {},
};

export function getOrdersSettings(): OrdersSettings {
  const s = readLS<Partial<OrdersSettings>>(OK.settings, {});
  const n = (v: unknown, d: number, lo = 0, hi = 1e9) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
  const rates: Record<string, number> = { ...DEFAULT_RATES };
  for (const [k, v] of Object.entries(s.rates ?? {})) if (/^[A-Z]{3}$/.test(k) && Number(v) > 0) rates[k] = Number(v);
  rates.IQD = 1;
  return {
    marginPct: n(s.marginPct, DEFAULT_ORDERS_SETTINGS.marginPct, 0, 1000),
    roundTo: Math.round(n(s.roundTo, DEFAULT_ORDERS_SETTINGS.roundTo, 0, 100000)),
    depositPct: n(s.depositPct, DEFAULT_ORDERS_SETTINGS.depositPct, 0, 100),
    deliveryBaghdad: Math.round(n(s.deliveryBaghdad, DEFAULT_ORDERS_SETTINGS.deliveryBaghdad)),
    deliveryOther: Math.round(n(s.deliveryOther, DEFAULT_ORDERS_SETTINGS.deliveryOther)),
    homeCity: String(s.homeCity ?? DEFAULT_ORDERS_SETTINGS.homeCity).trim().slice(0, 40) || DEFAULT_ORDERS_SETTINGS.homeCity,
    rates,
    rates_at: s.rates_at,
    messages: Object.fromEntries(Object.entries(s.messages ?? {}).filter(([k, v]) => STAGES.some((x) => x.id === k) && typeof v === "string" && v.trim()).map(([k, v]) => [k, String(v).slice(0, 1000)])),
  };
}
export function saveOrdersSettings(v: Partial<OrdersSettings>) {
  const cur = getOrdersSettings();
  const rates = v.rates ? { ...cur.rates, ...v.rates } : cur.rates;
  writeLS(OK.settings, { ...cur, ...v, rates, ...(v.rates ? { rates_at: Date.now() } : {}) });
}

export function getPlatforms(): Platform[] {
  const saved = readLS<Platform[] | null>(OK.platforms, null);
  if (saved) return saved;
  // First open: the well-known online suppliers, ready to edit.
  const list = DEFAULT_PLATFORMS.map((p) => ({ ...p, id: newId() }));
  writeLS(OK.platforms, list);
  return list;
}
export function savePlatform(v: Partial<Platform> & { name: string }): { ok: boolean; error?: string } {
  const name = v.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "اكتب اسم المورّد" };
  const list = getPlatforms();
  if (list.some((p) => p.id !== v.id && p.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: "يوجد مورّد بهذا الاسم" };
  const cur = v.id ? list.find((p) => p.id === v.id) : undefined;
  const num = (x: unknown, d: number) => (Number.isFinite(Number(x)) && Number(x) >= 0 ? Number(x) : d);
  const p: Platform = {
    id: cur?.id ?? newId(), name, country: String(v.country ?? cur?.country ?? "").trim().slice(0, 40),
    currency: /^[A-Z]{3}$/.test(String(v.currency)) ? String(v.currency) : cur?.currency ?? "USD",
    url: String(v.url ?? cur?.url ?? "").trim().slice(0, 300) || undefined,
    shipPct: num(v.shipPct, cur?.shipPct ?? 0), shipFlat: Math.round(num(v.shipFlat, cur?.shipFlat ?? 0)),
    customsPct: num(v.customsPct, cur?.customsPct ?? 0), days: Math.round(num(v.days, cur?.days ?? 14)),
    notes: String(v.notes ?? cur?.notes ?? "").trim().slice(0, 300) || undefined, active: v.active ?? cur?.active ?? true,
  };
  writeLS(OK.platforms, cur ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p]);
  return { ok: true };
}
export function deletePlatform(id: string) { writeLS(OK.platforms, getPlatforms().filter((p) => p.id !== id)); }
export const platformOf = (id?: string) => (id ? getPlatforms().find((p) => p.id === id) : undefined);
/** The supplier a link belongs to, from its address (amazon.com → Amazon). */
export function platformFromUrl(url: string): Platform | undefined {
  let host = "";
  try { host = new URL(url.trim()).hostname.toLowerCase(); } catch { return undefined; }
  const bare = host.replace(/^www\./, "");
  return getPlatforms().find((p) => {
    if (!p.url) return bare.includes(p.name.toLowerCase().replace(/\s+/g, ""));
    try { const h = new URL(p.url).hostname.toLowerCase().replace(/^(www|global)\./, ""); const root = h.split(".").slice(-2)[0]; return bare === h || bare.endsWith(`.${h}`) || (root.length > 3 && bare.split(".").includes(root)); } catch { return false; }
  });
}

export const getCouriers = () => readLS<Courier[]>(OK.couriers, []);
export function saveCourier(v: Partial<Courier> & { name: string }): { ok: boolean; error?: string } {
  const name = v.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "اكتب اسم شركة التوصيل" };
  const list = getCouriers();
  const cur = v.id ? list.find((c) => c.id === v.id) : undefined;
  const c: Courier = {
    id: cur?.id ?? newId(), name, phone: String(v.phone ?? cur?.phone ?? "").trim().slice(0, 40),
    feeBaghdad: Math.max(0, Math.round(Number(v.feeBaghdad ?? cur?.feeBaghdad ?? 0) || 0)),
    feeOther: Math.max(0, Math.round(Number(v.feeOther ?? cur?.feeOther ?? 0) || 0)),
    notes: String(v.notes ?? cur?.notes ?? "").slice(0, 300), active: v.active ?? cur?.active ?? true,
  };
  writeLS(OK.couriers, cur ? list.map((x) => (x.id === c.id ? c : x)) : [...list, c]);
  return { ok: true };
}
export function deleteCourier(id: string) { writeLS(OK.couriers, getCouriers().filter((c) => c.id !== id)); }

export const getOrders = () => readLS<Order[]>(OK.orders, []).sort((a, b) => b.created_at - a.created_at);
export const getOrder = (id: string) => readLS<Order[]>(OK.orders, []).find((o) => o.id === id);
function putOrder(o: Order) {
  const list = readLS<Order[]>(OK.orders, []);
  writeLS(OK.orders, list.some((x) => x.id === o.id) ? list.map((x) => (x.id === o.id ? o : x)) : [...list, o]);
}

// ── Prices ───────────────────────────────────────────────────────────────────
const roundUp = (v: number, step: number) => (step > 0 ? Math.ceil(v / step) * step : Math.round(v));
/**
 * A supplier product's landed cost and selling price in dinars: its price × the exchange rate, plus
 * the supplier's shipping share and customs, plus shipping per piece; then the margin, rounded up.
 */
export function priceForeign(foreign: number, currency: string, platform?: Pick<Platform, "shipPct" | "shipFlat" | "customsPct">, s = getOrdersSettings(), marginPct = s.marginPct) {
  const rate = s.rates[currency] ?? 0;
  const goods = Math.max(0, foreign) * rate;
  const ship = goods * ((platform?.shipPct ?? 0) / 100) + (platform?.shipFlat ?? 0);
  const customs = goods * ((platform?.customsPct ?? 0) / 100);
  const cost = Math.round(goods + ship + customs);
  const price = roundUp(cost * (1 + marginPct / 100), s.roundTo);
  return { rate, goods: Math.round(goods), ship: Math.round(ship), customs: Math.round(customs), cost, price, profit: price - cost };
}
export const deliveryFeeFor = (city: string, s = getOrdersSettings()) =>
  city.trim() && city.trim() !== s.homeCity ? s.deliveryOther : s.deliveryBaghdad;

function totals(lines: OrderLine[], deliveryFee: number, discount: number) {
  const itemsTotal = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const costTotal = lines.reduce((a, l) => a + l.qty * l.unitCost, 0);
  const d = Math.max(0, Math.min(itemsTotal, Math.round(discount || 0)));
  return { itemsTotal, costTotal, discount: d, total: itemsTotal - d + Math.max(0, Math.round(deliveryFee || 0)) };
}

// ── Saving ───────────────────────────────────────────────────────────────────
export interface OrderInput {
  id?: string;
  source: OrderSource;
  channel: Channel;
  date?: string;
  customer: { name: string; phone?: string; city?: string; address?: string };
  lines: (Partial<OrderLine> & { kind: OrderLine["kind"]; name: string; qty: number; unitPrice: number })[];
  cartUrl?: string;
  deliveryFee?: number;
  discount?: number;
  deposit?: number;
  notes?: string;
  shopId?: string;
  status?: OrderStatus;
}

/** The next order number on this device: «O-» and this device's letter, e.g. «O-B-105». */
function nextNo(): { no: number; ref: string } {
  const used = readLS<Order[]>(OK.orders, []).map((o) => o.no);
  const n = Math.max(readLS<number>(OK.counter, 100), ...used) + 1;
  writeLS(OK.counter, n);
  const tag = readLS<string>("station.deviceTag.v1", "");
  return { no: n, ref: tag ? `O-${tag}-${n}` : `O-${n}` };
}

export function saveOrder(input: OrderInput): { ok: boolean; id?: string; error?: string } {
  const name = input.customer.name.trim().slice(0, 120);
  if (!name) return { ok: false, error: "اكتب اسم الزبون" };
  const items = new Map(getItems().map((i) => [i.id, i]));
  const s = getOrdersSettings();
  const cur = input.id ? getOrder(input.id) : undefined;
  if (cur && ["out", "delivered", "returned", "cancelled"].includes(cur.status)) return { ok: false, error: "الطلب خرج للتوصيل أو أُغلق — لا يُعدَّل" };
  const lines: OrderLine[] = [];
  for (const l of input.lines) {
    const qty = Math.round(Number(l.qty) || 0);
    if (qty <= 0) continue;
    if (l.kind === "stock") {
      const it = l.itemId ? items.get(l.itemId) : undefined;
      if (!it) return { ok: false, error: `منتج غير موجود في المخزن: ${l.name}` };
      lines.push({ id: l.id ?? newId(), kind: "stock", itemId: it.id, name: it.name, qty, unitCost: it.cost, unitPrice: Math.max(0, Math.round(Number(l.unitPrice) || 0)), options: l.options?.trim().slice(0, 120) || undefined });
    } else {
      const nm = String(l.name ?? "").trim().slice(0, 200);
      const url = String(l.url ?? "").trim().slice(0, 1000) || undefined;
      if (!nm && !url) continue;
      const cur3 = /^[A-Z]{3}$/.test(String(l.currency)) ? String(l.currency) : undefined;
      const foreign = Number(l.foreignPrice) > 0 ? Number(l.foreignPrice) : undefined;
      const plat = platformOf(l.platformId) ?? (url ? platformFromUrl(url) : undefined);
      const calc = foreign && cur3 ? priceForeign(foreign, cur3, plat, s) : null;
      lines.push({
        id: l.id ?? newId(), kind: "ext", itemId: l.itemId, name: nm || url!, url, platformId: plat?.id ?? l.platformId, options: l.options?.trim().slice(0, 120) || undefined, qty,
        // The rate the line was priced at (kept when the order is edited later), else today's.
        foreignPrice: foreign, currency: cur3, rate: Number(l.rate) > 0 ? Number(l.rate) : calc?.rate,
        unitCost: Math.max(0, Math.round(Number(l.unitCost ?? calc?.cost ?? 0) || 0)),
        unitPrice: Math.max(0, Math.round(Number(l.unitPrice) || calc?.price || 0)),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(String(l.expiry ?? cur?.lines.find((x) => x.id === l.id)?.expiry ?? "")) ? { expiry: String(l.expiry ?? cur?.lines.find((x) => x.id === l.id)?.expiry) } : {}),
      });
    }
  }
  if (!lines.length && !input.cartUrl?.trim()) return { ok: false, error: "أضف منتجاً واحداً على الأقل (أو رابط السلة)" };
  const city = String(input.customer.city ?? "").trim().slice(0, 60);
  const fee = input.deliveryFee != null ? Math.max(0, Math.round(Number(input.deliveryFee) || 0)) : deliveryFeeFor(city, s);
  const t = totals(lines, fee, Number(input.discount) || 0);
  const labId = ensureLab(name, { phone: input.customer.phone, city }) ?? undefined;
  const now = Date.now();
  const num = cur ? { no: cur.no, ref: cur.ref } : nextNo();
  const status = cur?.status ?? input.status ?? "new";
  const o: Order = {
    ...(cur ?? {}),
    id: cur?.id ?? newId(), no: num.no, ref: num.ref, created_at: cur?.created_at ?? now, updated_at: now,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(input.date)) ? String(input.date) : cur?.date ?? todayYmd(),
    source: input.source, channel: input.channel in CHANNELS ? input.channel : "other",
    customer: { labId, name, phone: String(input.customer.phone ?? "").trim().slice(0, 40), city, address: String(input.customer.address ?? "").trim().slice(0, 300) },
    lines, cartUrl: input.cartUrl?.trim().slice(0, 1000) || undefined,
    itemsTotal: t.itemsTotal, deliveryFee: fee, discount: t.discount, total: t.total, costTotal: t.costTotal,
    deposit: Math.max(0, Math.min(t.total, Math.round(Number(input.deposit ?? cur?.deposit ?? 0) || 0))),
    status, history: cur?.history ?? [{ status, at: now }],
    notes: String(input.notes ?? "").trim().slice(0, 1000),
    ...(input.shopId ? { shopId: input.shopId } : {}),
  };
  putOrder(o);
  return { ok: true, id: o.id };
}

/** Details of the way (the supplier's order number, tracking, expected date, courier). */
export function setOrderInfo(id: string, v: Partial<Pick<Order, "supplierRef" | "tracking" | "eta" | "courierId" | "courierRef" | "courierFee" | "deposit" | "notes">>) {
  const o = getOrder(id);
  if (!o) return;
  const clean = (x: unknown, n: number) => (x == null ? undefined : String(x).trim().slice(0, n) || undefined);
  putOrder({
    ...o, updated_at: Date.now(),
    ...(v.supplierRef !== undefined ? { supplierRef: clean(v.supplierRef, 80) } : {}),
    ...(v.tracking !== undefined ? { tracking: clean(v.tracking, 120) } : {}),
    ...(v.eta !== undefined ? { eta: /^\d{4}-\d{2}-\d{2}$/.test(String(v.eta)) ? v.eta : undefined } : {}),
    ...(v.courierId !== undefined ? { courierId: v.courierId || undefined } : {}),
    ...(v.courierRef !== undefined ? { courierRef: clean(v.courierRef, 80) } : {}),
    ...(v.courierFee !== undefined ? { courierFee: Math.max(0, Math.round(Number(v.courierFee) || 0)) } : {}),
    ...(v.deposit !== undefined ? { deposit: Math.max(0, Math.min(o.total, Math.round(Number(v.deposit) || 0))) } : {}),
    ...(v.notes !== undefined ? { notes: String(v.notes).slice(0, 1000) } : {}),
  });
}

/**
 * The rate the products were actually bought at (the market dollar moves between the order and the
 * purchase): each supplier line's cost is worked out again at it, so the profit is the real one.
 * The selling prices the customer agreed to stay as they are.
 */
export function setActualRate(id: string, rate: number): { ok: boolean; error?: string } {
  const o = getOrder(id);
  if (!o) return { ok: false, error: "الطلب غير موجود" };
  if (o.received) return { ok: false, error: "دخلت منتجاته المخزن بكلفتها — لا تتغيّر" };
  if (!(rate > 0)) return { ok: false, error: "اكتب سعر صرف صحيحاً" };
  const s = getOrdersSettings();
  const lines = o.lines.map((l) => {
    if (l.kind !== "ext" || !l.foreignPrice || !l.currency || l.currency === "IQD") return l;
    const calc = priceForeign(l.foreignPrice, l.currency, platformOf(l.platformId), { ...s, rates: { ...s.rates, [l.currency]: rate } });
    return { ...l, rate, unitCost: calc.cost };
  });
  const costTotal = lines.reduce((a, l) => a + l.qty * l.unitCost, 0);
  putOrder({ ...o, lines, costTotal, updated_at: Date.now() });
  return { ok: true };
}

/** A supplier product's expiry date, written before it arrives (its batch enters the stock with it). */
export function setLineExpiry(id: string, lineId: string, expiry: string) {
  const o = getOrder(id);
  if (!o || o.received) return;
  const e = /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? expiry : undefined;
  putOrder({ ...o, updated_at: Date.now(), lines: o.lines.map((l) => (l.id === lineId ? { ...l, expiry: e } : l)) });
}

// ── Moving an order along ────────────────────────────────────────────────────
const EXT_SECTION = "طلبات خارجية";

/** Supplier lines received into the stock at their landed cost (each becomes / finds an item). */
function receiveExternal(o: Order): Order {
  if (o.received) return o;
  const lines = o.lines.map((l) => {
    if (l.kind !== "ext") return l;
    const itemId = l.itemId && getItems().some((i) => i.id === l.itemId) ? l.itemId : ensureStockItem(l.options ? `${l.name} (${l.options})` : l.name, EXT_SECTION, l.unitCost, l.unitPrice) ?? undefined;
    return { ...l, itemId };
  });
  receiveStock(lines.filter((l) => l.kind === "ext" && l.itemId).map((l) => ({ itemId: l.itemId!, qty: l.qty, unitCost: l.unitCost, ...(l.expiry ? { lot: o.ref, expiry: l.expiry } : {}) })), { note: `استلام طلب ${o.ref}` });
  return { ...o, lines, received: true };
}

/** The order as a credit invoice at the sales station (its deposit paid on it). */
async function invoice(o: Order): Promise<{ ok: boolean; order?: Order; error?: string }> {
  if (o.saleId && getSales().some((x) => x.id === o.saleId && x.status === "done")) return { ok: true, order: o };
  let cur = o;
  if (o.lines.some((l) => l.kind === "ext") && !o.received) cur = receiveExternal(o);
  const lines = cur.lines.filter((l) => l.itemId);
  if (!lines.length) return { ok: false, error: "لا منتجات مسعّرة في الطلب — أضفها قبل التوصيل" };
  const labId = ensureLab(cur.customer.name, { phone: cur.customer.phone, city: cur.customer.city });
  if (!labId) return { ok: false, error: "تعذّر تسجيل الزبون" };
  // The order's discount spread on the lines by their share; delivery is the courier's (not the shop's sale).
  const gross = lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const r = await createSale({
    labId, date: todayYmd(), pay: "credit", paid_now: Math.min(cur.deposit, gross - cur.discount),
    notes: [`طلب أونلاين ${cur.ref}`, CHANNELS[cur.channel], cur.notes].filter(Boolean).join(" · "),
    lines: lines.map((l) => ({
      itemId: l.itemId!, qty: l.qty, unitPrice: l.unitPrice, isFree: false, note: l.options,
      discountPct: 0, discountAmount: gross > 0 && cur.discount > 0 ? Math.round((cur.discount * l.qty * l.unitPrice) / gross) : undefined,
    })),
  });
  if (!r.ok || !r.id) return { ok: false, error: r.error ?? "تعذّر إنشاء الفاتورة" };
  return { ok: true, order: { ...cur, customer: { ...cur.customer, labId }, saleId: r.id } };
}

/**
 * Move an order to its next stage. Arriving at the warehouse puts its supplier products in the
 * stock; leaving with the courier makes the invoice; a return / cancel takes the invoice back.
 */
export async function setStatus(id: string, status: OrderStatus, note = ""): Promise<{ ok: boolean; error?: string }> {
  let o = getOrder(id);
  if (!o) return { ok: false, error: "الطلب غير موجود" };
  if (o.status === status) return { ok: true };
  if (status === "arrived" && o.lines.some((l) => l.kind === "ext")) o = receiveExternal(o);
  if (status === "out" || (status === "delivered" && !o.saleId)) {
    const r = await invoice(o);
    if (!r.ok || !r.order) return { ok: false, error: r.error };
    o = r.order;
  }
  if ((status === "returned" || status === "cancelled") && o.saleId) {
    const sale = getSales().find((x) => x.id === o!.saleId);
    if (sale?.status === "done") {
      const c = await cancelSale(sale.id);
      if (!c.ok) return { ok: false, error: c.error };
    }
  }
  const now = Date.now();
  o = { ...o, status, updated_at: now, history: [...o.history, { status, at: now, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) }] };
  putOrder(o);
  if (o.shopId) void import("./shop").then((m) => m.pushStatus(o!)).catch(() => undefined);
  return { ok: true };
}

/** Several orders at once (the suppliers page: one purchase for many customers). */
export async function setStatusMany(ids: string[], status: OrderStatus, info: Partial<Pick<Order, "supplierRef" | "tracking" | "eta" | "courierId">> = {}): Promise<{ done: number; errors: string[] }> {
  let done = 0;
  const errors: string[] = [];
  for (const id of ids) {
    if (Object.keys(info).length) setOrderInfo(id, info);
    const r = await setStatus(id, status);
    if (r.ok) done++; else errors.push(`${getOrder(id)?.ref ?? id}: ${r.error}`);
  }
  return { done, errors };
}

/** The courier brought the customer's money: the rest of the invoice is paid. */
export async function markCollected(id: string): Promise<{ ok: boolean; error?: string }> {
  const o = getOrder(id);
  if (!o) return { ok: false, error: "الطلب غير موجود" };
  if (o.collected) return { ok: true };
  if (o.status !== "delivered") { const r = await setStatus(id, "delivered"); if (!r.ok) return r; }
  const cur = getOrder(id)!;
  const sale = cur.saleId ? getSales().find((x) => x.id === cur.saleId) : undefined;
  if (sale && sale.status === "done") {
    const paid = getPayments().filter((p) => p.sale_id === sale.id).reduce((a, p) => a + p.amount, 0);
    const rest = sale.net_total - paid;
    if (rest > 0) {
      const courier = getCouriers().find((c) => c.id === cur.courierId);
      const r = await addPayment({ lab_id: sale.lab_id, amount: rest, sale_id: sale.id, method: "cash", note: `تحصيل طلب ${cur.ref}${courier ? ` عبر ${courier.name}` : ""}` });
      if (!r.ok) return { ok: false, error: r.error };
    }
  }
  putOrder({ ...cur, collected: true, collected_at: Date.now(), updated_at: Date.now() });
  return { ok: true };
}

export function deleteOrder(id: string): { ok: boolean; error?: string } {
  const o = getOrder(id);
  if (!o) return { ok: true };
  if (o.saleId && getSales().some((x) => x.id === o.saleId && x.status === "done")) return { ok: false, error: "للطلب فاتورة — ألغِ الطلب أولاً (تُلغى فاتورته)" };
  if (o.received) return { ok: false, error: "دخلت منتجاته المخزن — ألغِ الطلب بدلاً من حذفه" };
  writeLS(OK.orders, readLS<Order[]>(OK.orders, []).filter((x) => x.id !== id));
  return { ok: true };
}

export const invoiceRef = (o: Order) => { const s = o.saleId ? getSales().find((x) => x.id === o.saleId) : undefined; return s ? saleRef(s) : null; };

// ── Figures ──────────────────────────────────────────────────────────────────
export const isOpen = (o: Order) => !["delivered", "returned", "cancelled"].includes(o.status);
export const remaining = (o: Order) => (o.collected ? 0 : Math.max(0, o.total - o.deposit));

/** The orders page: how many at each stage, the money on the way. */
export function ordersSummary(list = getOrders()) {
  const count = Object.fromEntries(STAGES.map((s) => [s.id, 0])) as Record<OrderStatus, number>;
  for (const o of list) count[o.status]++;
  const open = list.filter(isOpen);
  const withCourier = list.filter((o) => o.status === "out" || (o.status === "delivered" && !o.collected));
  return {
    count,
    open: open.length,
    openValue: open.reduce((a, o) => a + o.total, 0),
    deposits: open.reduce((a, o) => a + o.deposit, 0),
    /** Money the couriers hold or will bring (COD). */
    cod: withCourier.reduce((a, o) => a + remaining(o), 0),
    toBuy: list.filter((o) => o.status === "confirmed" && o.source !== "stock").length,
    late: list.filter((o) => (o.status === "ordered" || o.status === "shipped") && o.eta && o.eta < todayYmd()).length,
  };
}

/** A period's orders: sales, profit (per order, per product, per supplier), by channel, by stage. */
export function ordersReport(from: string, to: string) {
  const list = getOrders().filter((o) => o.date >= from && o.date <= to);
  const done = list.filter((o) => o.status === "delivered");
  const live = list.filter((x) => x.status !== "cancelled");
  const sum = (xs: Order[], f: (o: Order) => number) => xs.reduce((a, o) => a + f(o), 0);
  const byPlatform = new Map<string, { name: string; orders: number; pieces: number; cost: number; sales: number; profit: number }>();
  for (const o of live) for (const l of o.lines.filter((x) => x.kind === "ext")) {
    const p = platformOf(l.platformId);
    const k = p?.id ?? "—";
    const r = byPlatform.get(k) ?? { name: p?.name ?? "بلا مورّد", orders: 0, pieces: 0, cost: 0, sales: 0, profit: 0 };
    r.pieces += l.qty; r.cost += l.qty * l.unitCost; r.sales += l.qty * l.unitPrice; r.profit = r.sales - r.cost;
    byPlatform.set(k, r);
  }
  for (const o of live) {
    const seen = new Set(o.lines.filter((l) => l.kind === "ext").map((l) => platformOf(l.platformId)?.id ?? "—"));
    for (const k of seen) byPlatform.get(k)!.orders++;
  }
  const byChannel = new Map<Channel, { orders: number; total: number }>();
  for (const o of live) {
    const r = byChannel.get(o.channel) ?? { orders: 0, total: 0 };
    r.orders++; r.total += o.total;
    byChannel.set(o.channel, r);
  }
  const bySource = (Object.keys(SOURCES) as OrderSource[]).map((k) => ({ source: k, orders: list.filter((o) => o.source === k && o.status !== "cancelled").length }));
  // Each delivered order: what it sold, what it cost, and what is left after the courier.
  const byOrder = done.map((o) => {
    const sales = o.itemsTotal - o.discount;
    const profit = sales - o.costTotal;
    const net = profit + o.deliveryFee - (o.courierFee ?? 0);
    return { id: o.id, ref: o.ref, date: o.date, customer: o.customer.name, source: o.source, sales, cost: o.costTotal, delivery: o.deliveryFee, courierFee: o.courierFee ?? 0, profit, net, pct: sales > 0 ? Math.round((profit / sales) * 100) : 0 };
  }).sort((a, b) => b.net - a.net);
  // Each product sold in the delivered orders (the order's discount spread on its lines by their share).
  const byProduct = new Map<string, { name: string; qty: number; sales: number; cost: number; profit: number }>();
  for (const o of done) {
    const gross = o.itemsTotal || 1;
    for (const l of o.lines) {
      const k = l.itemId ?? `n:${l.name.toLowerCase()}`;
      const r = byProduct.get(k) ?? { name: l.name, qty: 0, sales: 0, cost: 0, profit: 0 };
      const sold = l.qty * l.unitPrice - (o.discount * l.qty * l.unitPrice) / gross;
      r.qty += l.qty; r.sales += sold; r.cost += l.qty * l.unitCost; r.profit = r.sales - r.cost;
      byProduct.set(k, r);
    }
  }
  const returned = list.filter((o) => o.status === "returned");
  const profit = sum(done, (o) => o.itemsTotal - o.discount - o.costTotal);
  const delivery = sum(done, (o) => o.deliveryFee);
  const courierFees = sum(done, (o) => o.courierFee ?? 0);
  /** What returns cost: the courier's fee on each returned parcel (nothing was sold). */
  const returnLoss = sum(returned, (o) => o.courierFee ?? 0);
  return {
    orders: list.length,
    delivered: done.length,
    returned: returned.length,
    cancelled: list.filter((o) => o.status === "cancelled").length,
    sales: sum(done, (o) => o.itemsTotal - o.discount),
    cost: sum(done, (o) => o.costTotal),
    profit,
    delivery,
    courierFees,
    returnLoss,
    /** Profit after delivery: + delivery charged to customers − courier fees − returns' fees. */
    net: profit + delivery - courierFees - returnLoss,
    byOrder,
    byProduct: [...byProduct.values()].map((r) => ({ ...r, sales: Math.round(r.sales), profit: Math.round(r.profit) })).sort((a, b) => b.profit - a.profit),
    byPlatform: [...byPlatform.values()].sort((a, b) => b.sales - a.sales),
    byChannel: [...byChannel.entries()].map(([ch, v]) => ({ channel: ch, label: CHANNELS[ch], ...v })).sort((a, b) => b.total - a.total),
    bySource,
  };
}

// ── Couriers' money ──────────────────────────────────────────────────────────
export const getSettlements = () => readLS<Settlement[]>(OK.settlements, []).sort((a, b) => b.at - a.at);

/**
 * What a courier holds: parcels out, delivered but not yet handed over (their cash), and returned
 * parcels whose fee is still to be paid.
 */
export function courierBalances() {
  const all = getOrders().filter((o) => o.courierId);
  const list = all.filter((o) => o.status === "out" || (o.status === "delivered" && !o.collected));
  const returns = all.filter((o) => o.status === "returned" && (o.courierFee ?? 0) > 0 && !o.settledId);
  return getCouriers().map((c) => {
    const mine = list.filter((o) => o.courierId === c.id);
    const back = returns.filter((o) => o.courierId === c.id);
    const delivered = mine.filter((o) => o.status === "delivered");
    return {
      courier: c, orders: mine, returns: back,
      cod: mine.reduce((a, o) => a + remaining(o), 0), fees: mine.reduce((a, o) => a + (o.courierFee ?? 0), 0),
      /** Ready to hand over now: the delivered parcels' cash less their fees and the returns' fees. */
      due: delivered.reduce((a, o) => a + remaining(o) - (o.courierFee ?? 0), 0) - back.reduce((a, o) => a + (o.courierFee ?? 0), 0),
      returnFees: back.reduce((a, o) => a + (o.courierFee ?? 0), 0),
    };
  });
}

/**
 * The courier handed over the cash of some delivered parcels (and settled the fees of returned
 * ones): each delivered order is collected (a payment on its invoice), and the hand-over is kept
 * as a statement — with any difference between what was expected and what came.
 */
export async function settleCourier(courierId: string, orderIds: string[], received?: number, note = ""): Promise<{ ok: boolean; settlement?: Settlement; error?: string }> {
  const c = getCouriers().find((x) => x.id === courierId);
  if (!c) return { ok: false, error: "شركة التوصيل غير موجودة" };
  const picked = orderIds.map((id) => getOrder(id)).filter((o): o is Order => !!o && o.courierId === courierId && !o.settledId
    && ((o.status === "delivered" && !o.collected) || (o.status === "returned" && (o.courierFee ?? 0) > 0)));
  if (!picked.length) return { ok: false, error: "اختر طلباً مسلَّماً أو راجعاً واحداً على الأقل" };
  const delivered = picked.filter((o) => o.status === "delivered");
  const back = picked.filter((o) => o.status === "returned");
  const cod = delivered.reduce((a, o) => a + remaining(o), 0);
  const fees = delivered.reduce((a, o) => a + (o.courierFee ?? 0), 0);
  const returnFees = back.reduce((a, o) => a + (o.courierFee ?? 0), 0);
  const expected = cod - fees - returnFees;
  const id = newId();
  const done: Order[] = [];
  for (const o of delivered) {
    const r = await markCollected(o.id);
    if (!r.ok) return { ok: false, error: `${o.ref}: ${r.error}` };
    done.push(getOrder(o.id)!);
  }
  done.push(...back);
  for (const o of done) putOrder({ ...getOrder(o.id)!, settledId: id, updated_at: Date.now() });
  const now = Date.now();
  const st: Settlement = {
    id, courierId, courierName: c.name, at: now, date: todayYmd(), orderIds: done.map((o) => o.id), refs: done.map((o) => o.ref),
    cod, fees, returnFees, expected, received: Number.isFinite(Number(received)) && received != null ? Math.round(Number(received)) : expected,
    ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}),
  };
  writeLS(OK.settlements, [...readLS<Settlement[]>(OK.settlements, []), st]);
  return { ok: true, settlement: st };
}

// ── Telling the customer ─────────────────────────────────────────────────────
/** The default WhatsApp message of each stage. Words in {…} are filled from the order. */
export const DEFAULT_MESSAGES: Record<OrderStatus, string> = {
  new: "مرحباً {الاسم}، وصلنا طلبك رقم {الطلب} من {المتجر}، وسنتواصل معك لتأكيده قريباً.",
  confirmed: "مرحباً {الاسم}، تم تأكيد طلبك رقم {الطلب}.\nالمجموع: {المجموع} — العربون المستلم: {العربون}.",
  ordered: "مرحباً {الاسم}، طلبنا منتجات طلبك رقم {الطلب} من المورّد، وسنبلغك عند شحنها.",
  shipped: "مرحباً {الاسم}، طلبك رقم {الطلب} في الشحن الآن.\nالوصول المتوقع: {الموعد}.",
  arrived: "مرحباً {الاسم}، وصل طلبك رقم {الطلب} إلى مستودعنا، ونجهّزه للتوصيل.",
  ready: "مرحباً {الاسم}، طلبك رقم {الطلب} جاهز وسيخرج مع المندوب قريباً.",
  out: "مرحباً {الاسم}، طلبك رقم {الطلب} مع المندوب الآن 🚚\nالمبلغ عند الاستلام: {المبلغ}.",
  delivered: "مرحباً {الاسم}، تم تسليم طلبك رقم {الطلب}. شكراً لثقتك بـ{المتجر} 🌸 يسعدنا سماع رأيك.",
  returned: "مرحباً {الاسم}، رجع طلبك رقم {الطلب} إلينا. راسلنا إن أردت إعادة إرساله.",
  cancelled: "مرحباً {الاسم}، أُلغي طلبك رقم {الطلب}. نعتذر، ويسعدنا خدمتك في أي وقت.",
};
/** The words a message may use, and what each one becomes. */
export const MESSAGE_WORDS: { word: string; hint: string }[] = [
  { word: "{الاسم}", hint: "اسم الزبون" }, { word: "{الطلب}", hint: "رقم الطلب" }, { word: "{المتجر}", hint: "اسم المتجر" },
  { word: "{المرحلة}", hint: "مرحلة الطلب" }, { word: "{المجموع}", hint: "مجموع الطلب" }, { word: "{العربون}", hint: "العربون المدفوع" },
  { word: "{المبلغ}", hint: "الباقي عند الاستلام" }, { word: "{الموعد}", hint: "الوصول المتوقع" }, { word: "{التتبع}", hint: "رقم التتبع" },
];

/** A WhatsApp message to the customer about the order's stage (the shop's own wording when set). */
export function statusMessage(o: Order, company: string, trackLink?: string | null, s = getOrdersSettings()): string {
  const money = (n: number) => `${Math.round(n).toLocaleString("en-US")} د.ع`;
  const words: Record<string, string> = {
    "{الاسم}": o.customer.name, "{الطلب}": o.ref, "{المتجر}": company || "متجرنا", "{المرحلة}": stageOf(o.status).label,
    "{المجموع}": money(o.total), "{العربون}": money(o.deposit), "{المبلغ}": money(remaining(o)), "{الموعد}": o.eta || "قريباً", "{التتبع}": o.tracking || "—",
  };
  let text = (s.messages[o.status] || DEFAULT_MESSAGES[o.status]).replace(/\{[^{}]+\}/g, (w) => words[w] ?? w);
  if (trackLink && o.shopId && !["delivered", "cancelled", "returned"].includes(o.status)) text += `\nتتبّع طلبك برقم هاتفك: ${trackLink}`;
  return text;
}

/** The customer was told about the order's current stage (shown in its history). */
export function markNotified(id: string) {
  const o = getOrder(id);
  if (!o || !o.history.length) return;
  const h = [...o.history];
  h[h.length - 1] = { ...h[h.length - 1], notified: Date.now() };
  putOrder({ ...o, history: h });
}
/** Was the customer told about the stage the order is at now? */
export const notifiedNow = (o: Order) => !!o.history[o.history.length - 1]?.notified;
