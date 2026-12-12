"use client";

/** Settings, the lists and reports read from the records, the admin panel's price list, backup and restore, statistics, storage. Part of lib/supply/store (see store.ts). */

import { readLS, writeLS, newId, todayYmd, downloadJson } from "@/lib/local/util";
import { kvGet, kvSet, kvRemove, kvFlush, kvSyncedEntries, kvBytes, kvLarge, storageQuota } from "@/lib/local/kv";
import { DEFAULT_SETTINGS, cleanSettings } from "@/lib/settings-shared";
import type { ReportData, ReportRow } from "@/components/docs/ReportDoc";
import { publishSettingImage } from "@/lib/sync/media";
import { lastMonths, type StatsData } from "@/components/stats/StatsBoard";
import { type Device, type Item, K, type Lab, type Sale, type SaleLine, type SaleReturn, getDevices, getItems, getLabs, getLots, getReturns, getSales, getSettings, saleRef } from "./base";
import { type Res, addMoves, deviceId } from "./internal";
import { lotBalances } from "./stock";

// ── Settings (report customizer) ─────────────────────────────────────────────
export async function updateSettings(v: Record<string, unknown>): Promise<Res> {
  const cur = getSettings();
  const next = cleanSettings(v && typeof v === "object" ? v : {}, cur);
  return writeLS(K.settings, next) ? { ok: true } : { ok: false, error: "تعذّر الحفظ على هذا الجهاز" };
}
export async function updateImage(kind: string, dataUrl: string): Promise<Res> {
  if (kind !== "logo" && kind !== "signature" && kind !== "stamp") return { ok: false, error: "bad_kind" };
  if (dataUrl && !/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) return { ok: false, error: "الصورة غير مناسبة — اختر PNG أو JPG" };
  if (!writeLS(K.settings, { ...getSettings(), [kind]: dataUrl })) return { ok: false, error: "تعذّر الحفظ على هذا الجهاز" };
  publishSettingImage(kind, dataUrl);
  return { ok: true };
}

// ── Derived views (labs list, reports, statistics) ───────────────────────────
export function labRows() {
  const sales = getSales().filter((s) => s.status === "done");
  return getLabs()
    .map((l) => {
      const mine = sales.filter((s) => s.lab_id === l.id);
      return {
        id: l.id, name: l.name, owner_name: l.owner_name ?? null, phone: l.phone ?? null, city: l.city ?? null, address: l.address ?? null,
        is_active: l.is_active, notes: l.notes ?? null,
        sales_count: mine.length,
        net_total: mine.reduce((a, s) => a + s.net_total, 0),
        last_sale: mine.map((s) => s.sale_date).sort().pop() ?? null,
      };
    })
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name, "ar"));
}

/** The nearest expiry of an item: its earliest batch still in stock, else its own expiry field. */
export function nearestExpiry(item: Pick<Item, "id" | "expiry">, bal = lotBalances(), lots = getLots()): string | null {
  const e = lots.filter((l) => l.item_id === item.id && l.expiry && (bal.get(l.id) ?? 0) > 0).map((l) => l.expiry!).sort()[0];
  return e ?? item.expiry ?? null;
}
export function itemRows() {
  const devices = new Map(getDevices().map((d) => [d.id, d]));
  const bal = lotBalances(), lots = getLots();
  return getItems()
    .map((i) => ({
      device_id: i.deviceId ?? null, expiry: nearestExpiry(i, bal, lots),
      id: i.id, name: i.name, price: i.price, discount_pct: i.discount_pct, cost: i.cost, quantity: i.quantity, unit: i.unit,
      notes: i.notes ?? null, is_active: i.is_active, min_qty: i.min_qty ?? null, pack: i.pack && i.pack > 1 ? i.pack : null,
      device_name: i.deviceId ? devices.get(i.deviceId)?.name ?? null : null,
      device_kind: i.deviceId ? devices.get(i.deviceId)?.kind ?? null : null,
    }))
    .sort((a, b) => (a.device_name ?? "￿").localeCompare(b.device_name ?? "￿") || a.name.localeCompare(b.name));
}

export function deviceRows() {
  const items = getItems();
  const done = getSales().filter((s) => s.status === "done");
  return getDevices()
    .map((d) => {
      const ids = new Set(items.filter((i) => i.deviceId === d.id).map((i) => i.id));
      return {
        id: d.id, name: d.name, kind: d.kind ?? null, notes: d.notes ?? null,
        items: ids.size,
        kits_sold: done.reduce((a, s) => a + s.lines.filter((l) => ids.has(l.item_id)).reduce((b, l) => b + l.qty, 0), 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Sales in a period (and optionally one lab), cancelled ones left out. */
export function salesIn(from: string, to: string, labId = "", rep = ""): Sale[] {
  return getSales().filter((s) => s.status === "done" && (!from || s.sale_date >= from) && (!to || s.sale_date <= to) && (!labId || s.lab_id === labId) && (!rep || s.rep === rep));
}
/** The sales representatives named on this device's invoices. */
export const salesReps = () => [...new Set(getSales().map((s) => s.rep).filter((r): r is string => !!r))].sort((a, b) => a.localeCompare(b, "ar"));

/** The financial statement for a period and (optionally) one lab and / or one sales rep. */
/** «المنتجات المجانية في مربع الإجمالي» is off (the default): free items stay out of the totals. */
function freeOutOfTotals(): boolean {
  return readLS<{ freeInTotals?: boolean }>(K.prefs, {}).freeInTotals !== true;
}
/** The free value a sale counted in its gross (and again as a discount): newer sales did, older ones did not. */
function freeCounted(s: Sale): number {
  if (!(Number(s.free_value) > 0)) return 0;
  const all = s.lines.reduce((a, l) => a + l.qty * l.unit_price, 0), paid = s.lines.reduce((a, l) => a + (l.is_free ? 0 : l.qty * l.unit_price), 0);
  return Math.abs(s.gross_total - all) < Math.abs(s.gross_total - paid) ? Number(s.free_value) : 0;
}

export function financeReport(from: string, to: string, labId = "", rep = ""): ReportData {
  const list = salesIn(from, to, labId, rep).sort((a, b) => a.sale_date.localeCompare(b.sale_date) || a.sale_no - b.sale_no);
  // Returns count in the period they were made in, for the invoices the filters keep.
  const allSales = new Map(getSales().map((s) => [s.id, s]));
  const rets = getReturns().filter((r) => {
    const s = allSales.get(r.sale_id);
    return !!s && s.status === "done" && (!from || r.date >= from) && (!to || r.date <= to) && (!labId || r.lab_id === labId) && (!rep || s.rep === rep);
  });
  const retOf = (pred: (r: SaleReturn) => boolean) => rets.filter(pred).reduce((a, r) => ({ v: a.v + r.total, c: a.c + r.cost_total }), { v: 0, c: 0 });
  const sum = (f: (s: Sale) => number, xs = list) => xs.reduce((a, s) => a + f(s), 0);
  // «المنتجات المجانية في مربع الإجمالي» (Settings) off: free items add nothing to the sales and take
  // nothing off as a discount — as on the printed invoice (an invoice that counted them at their
  // price, the newer ones, has them taken out again; the older ones never had them in).
  const freeOut = freeOutOfTotals();
  const freeIn = (s: Sale) => (freeOut ? freeCounted(s) : 0);
  const grossOf = (s: Sale) => s.gross_total - freeIn(s), discOf = (s: Sale) => s.discount_total - freeIn(s);
  const kits = list.reduce((a, s) => a + s.lines.reduce((b, l) => b + l.qty, 0), 0);
  const freeKits = list.reduce((a, s) => a + s.lines.filter((l) => l.is_free).reduce((b, l) => b + l.qty, 0), 0);
  const row = (key: string, label: string, xs: Sale[], back: { v: number; c: number }, sub?: string): ReportRow => ({
    key, label, sub, sales_count: xs.length,
    gross: sum(grossOf, xs), discount: sum(discOf, xs), free_value: sum((s) => s.free_value, xs),
    net: sum((s) => s.net_total, xs) - back.v, profit: sum((s) => s.net_total - s.cost_total, xs) - (back.v - back.c),
    returns: back.v,
  });
  const labs = new Map<string, { name: string; xs: Sale[] }>();
  for (const s of list) { const g = labs.get(s.lab_id) ?? { name: s.lab_name, xs: [] }; g.xs.push(s); g.name = s.lab_name; labs.set(s.lab_id, g); }
  for (const r of rets) if (!labs.has(r.lab_id)) labs.set(r.lab_id, { name: r.lab_name, xs: [] });
  const back = retOf(() => true);
  return {
    from, to, freeOut,
    labLabel: (labId ? getLabs().find((l) => l.id === labId)?.name ?? "—" : "كل الزبائن") + (rep ? ` — المندوب: ${rep}` : ""),
    totals: {
      sales_count: list.length, kits, free_kits: freeKits,
      gross: sum(grossOf), discount: sum(discOf), free_value: sum((s) => s.free_value),
      net: sum((s) => s.net_total) - back.v, cost: sum((s) => s.cost_total) - back.c, profit: sum((s) => s.net_total - s.cost_total) - (back.v - back.c),
      returns: back.v,
    },
    byLab: [...labs].map(([id, g]) => row(id, g.name, g.xs, retOf((r) => r.lab_id === id))).sort((a, b) => b.net - a.net),
    sales: list.map((s) => row(s.id, `#${saleRef(s)}`, [s], retOf((r) => r.sale_id === s.id), `${s.sale_date} — ${s.lab_name}`)),
  };
}

// ── The admin panel's price list («قائمة أسعار من لوحة الإدارة») ─────────────────
export interface PriceList { app: "spir-price-list"; version: 1; at: number; company?: string; items: { name: string; device: string | null; kind?: string | null; price: number; discount_pct: number; cost: number; unit?: string; min_qty?: number | null }[] }
export const isPriceList = (x: unknown): x is PriceList => !!x && typeof x === "object" && (x as PriceList).app === "spir-price-list" && Array.isArray((x as PriceList).items);
/**
 * The panel's prices into this station: an item of the same name and device takes the list's
 * price, discount and cost (its stock stays as it is); with `addNew`, the list's other items are
 * added with no stock.
 */
export async function importPriceList(raw: unknown, addNew: boolean): Promise<{ ok: boolean; updated: number; added: number; error?: string }> {
  if (!isPriceList(raw)) return { ok: false, updated: 0, added: 0, error: "الملف ليس قائمة أسعار من لوحة الإدارة" };
  const devs = getDevices();
  const devName = (id?: string) => devs.find((d) => d.id === id)?.name.toLowerCase() ?? "";
  let items = getItems(), updated = 0, added = 0;
  for (const x of raw.items.slice(0, 10000)) {
    const name = String(x.name ?? "").trim().slice(0, 160);
    if (!name) continue;
    const dn = String(x.device ?? "").trim().toLowerCase();
    const price = Math.max(0, Number(x.price) || 0), cost = Math.max(0, Number(x.cost) || 0), discount_pct = Math.min(100, Math.max(0, Number(x.discount_pct) || 0));
    const cur = items.find((i) => i.name.toLowerCase() === name.toLowerCase() && devName(i.deviceId) === dn);
    if (cur) {
      if (cur.price !== price || cur.cost !== cost || cur.discount_pct !== discount_pct) { items = items.map((i) => (i.id === cur.id ? { ...i, price, cost, discount_pct } : i)); updated++; }
    } else if (addNew) {
      const item: Item = { id: newId(), name, deviceId: x.device ? deviceId(String(x.device).trim().slice(0, 120)) : undefined, price, discount_pct, cost, quantity: 0, unit: String(x.unit ?? "").slice(0, 20) || "قطعة", is_active: true, ledger: true, ...(x.min_qty != null ? { min_qty: Math.max(0, Math.round(Number(x.min_qty))) } : {}) };
      items = [...items, item]; added++;
    }
  }
  writeLS(K.items, items);
  await kvFlush();
  return { ok: true, updated, added };
}

// ── Backup / restore / demo ──────────────────────────────────────────────────
export interface StationBackup { app: "spir-supply-station"; version: 1; at: number; data: Record<string, string>; keys?: string[] }
const BACKUP_KEYS = [K.labs, K.devices, K.items, K.moves, K.sales, K.settings, K.counter, K.trash, K.prefs, K.pages,
  K.lots, K.payments, K.receiptCounter, K.returns, K.returnCounter, K.quotes, K.quoteCounter, K.labPrices, K.promos, K.counts,
  "station.staff.v1", "station.audit.v1",
  // «الطلبات أونلاين» go with the station backup.
  "orders.orders.v1", "orders.settings.v1", "orders.counter.v1", "orders.platforms.v1", "orders.couriers.v1", "orders.settlements.v1", "orders.photos.v1"];
/** What the first backups held (before «keys» was written into the file). */
const FIRST_BACKUP_KEYS = [K.labs, K.devices, K.items, K.moves, K.sales, K.settings, K.counter];

export function exportBackup(): StationBackup {
  const data: Record<string, string> = {};
  for (const k of BACKUP_KEYS) {
    const v = kvGet(k);
    if (v != null) data[k] = v;
  }
  kvSet(K.backupAt, String(Date.now()));
  return { app: "spir-supply-station", version: 1, at: Date.now(), data, keys: BACKUP_KEYS };
}
export function downloadBackup() {
  downloadJson(`sales-station-backup-${todayYmd()}.json`, exportBackup());
}
export async function importBackup(raw: unknown): Promise<boolean> {
  const b = raw as Partial<StationBackup>;
  if (!b || b.app !== "spir-supply-station" || typeof b.data !== "object" || !b.data) return false;
  // Only what the file knew about is replaced: a backup from an older version leaves the newer
  // kinds of data (trash, station options, custom pages) as they are instead of erasing them.
  const known = Array.isArray(b.keys) ? BACKUP_KEYS.filter((k) => b.keys!.includes(k)) : FIRST_BACKUP_KEYS;
  for (const k of known) {
    const v = (b.data as Record<string, unknown>)[k];
    if (typeof v === "string") kvSet(k, v);
    else kvRemove(k);
  }
  await kvFlush();
  return true;
}
export const lastBackupAt = () => Number(kvGet(K.backupAt)) || 0;
export const hasData = () => getLabs().length + getItems().length + getSales().length > 0;
export const syncedCount = () => kvSyncedEntries().length;

/** A few labs, devices and items to try the station with (only on an empty station). */
export async function loadDemo(): Promise<boolean> {
  if (hasData()) return false;
  const dev = (name: string, kind: string): Device => ({ id: newId(), name, kind });
  const d = [dev("العناية بالبشرة", "Skincare — عناية بالبشرة"), dev("المكياج", "Makeup — مكياج"), dev("الملابس", "Clothing — ملابس")];
  writeLS(K.devices, d);
  const item = (name: string, dv: Device, price: number, pct: number, cost: number, qty: number): Item =>
    ({ id: newId(), name, deviceId: dv.id, price, discount_pct: pct, cost, quantity: qty, unit: "قطعة", is_active: true, ledger: true });
  const demoItems = [
    item("COSRX Snail Essence 100ml", d[0], 150000, 5, 110000, 40),
    item("Beauty of Joseon Sunscreen", d[0], 120000, 0, 85000, 30),
    item("Fit Me Foundation", d[1], 45000, 10, 30000, 60),
    item("Rom&nd Lip Tint", d[1], 50000, 10, 32000, 50),
    item("SHEIN Summer Dress", d[2], 250000, 5, 180000, 20),
    item("Oversized Hoodie", d[2], 300000, 0, 210000, 15),
  ];
  writeLS(K.items, demoItems);
  addMoves(demoItems.map((i) => ({ itemId: i.id, qty: i.quantity, kind: "in" as const, unit_cost: i.cost, note: "رصيد افتتاحي" })));
  const lab = (name: string, owner: string, phone: string, city: string, active = true): Lab =>
    ({ id: newId(), name, owner_name: owner, phone, city, is_active: active, created_at: Date.now() });
  writeLS(K.labs, [lab("زينب علي", "زينب علي", "07701234567", "بغداد"), lab("مريم حسين", "مريم حسين", "07809876543", "بغداد"), lab("نور كاظم", "نور كاظم", "07501112233", "النجف", false)]);
  return true;
}

export { DEFAULT_SETTINGS };

// ── Statistics (محطة الإحصائيات) ─────────────────────────────────────────────
/** The statistics board from this device's sales since `from` ("" → all), months ending at `now`. */
export function statsData(from: string, now: string, to = ""): StatsData {
  const all = getSales().filter((s) => s.status === "done");
  const list = all.filter((s) => (!from || s.sale_date >= from) && (!to || s.sale_date <= to));
  const freeOut = freeOutOfTotals();
  // Items given back come off what was sold (their value, their cost, the kits).
  const saleById = new Map(all.map((s) => [s.id, s]));
  const allRets = getReturns().filter((r) => saleById.has(r.sale_id));
  const rets = allRets.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  const retVal = rets.reduce((a, r) => a + r.total, 0), retCost = rets.reduce((a, r) => a + r.cost_total, 0);
  const retLines = rets.flatMap((r) => r.lines.map((l) => ({ ...l, sale: saleById.get(r.sale_id)! })));
  const retOfLine = (pred: (sl: SaleLine) => boolean) => retLines.filter((l) => pred(l.sale.lines[l.line] ?? ({} as SaleLine)))
    .reduce((a, l) => ({ kits: a.kits + l.qty, profit: a.profit + l.amount - l.qty * l.unit_cost }), { kits: 0, profit: 0 });
  const lines = list.flatMap((s) => s.lines);
  const profitOf = (l: SaleLine) => l.line_total - l.qty * l.unit_cost;
  const group = <K extends string>(key: (l: SaleLine) => K) => {
    const m = new Map<K, SaleLine[]>();
    for (const l of lines) m.set(key(l), [...(m.get(key(l)) ?? []), l]);
    return [...m];
  };
  const labs = getLabs();
  const months = lastMonths(now);
  const firstMonth = months[0];
  return {
    totals: {
      sales: list.length,
      net: list.reduce((a, s) => a + s.net_total, 0) - retVal,
      profit: list.reduce((a, s) => a + s.net_total - s.cost_total, 0) - (retVal - retCost),
      discount: list.reduce((a, s) => a + s.discount_total - (freeOut ? freeCounted(s) : 0), 0),
      free: list.reduce((a, s) => a + s.free_value, 0),
      kits: lines.reduce((a, l) => a + l.qty, 0) - retLines.reduce((a, l) => a + l.qty, 0),
      free_kits: lines.filter((l) => l.is_free).reduce((a, l) => a + l.qty, 0),
    },
    labs: { total: labs.length, active: labs.filter((l) => l.is_active).length, buying: new Set(list.map((s) => s.lab_id)).size },
    byDevice: group((l) => l.device_name ?? "بدون قسم")
      .map(([label, ls]) => { const back = retOfLine((sl) => (sl.device_name ?? "بدون قسم") === label); return { label, sub: ls.find((l) => l.device_kind)?.device_kind ?? null, kits: ls.reduce((a, l) => a + l.qty, 0) - back.kits, profit: ls.reduce((a, l) => a + profitOf(l), 0) - back.profit }; })
      .sort((a, b) => b.kits - a.kits),
    byKind: group((l) => l.device_kind || "غير محدد")
      .map(([label, ls]) => { const back = retOfLine((sl) => (sl.device_kind || "غير محدد") === label); return { label, kits: ls.reduce((a, l) => a + l.qty, 0) - back.kits, profit: ls.reduce((a, l) => a + profitOf(l), 0) - back.profit }; })
      .sort((a, b) => b.kits - a.kits),
    byLab: labs
      .filter((l) => l.is_active)
      .map((l) => {
        const mine = list.filter((s) => s.lab_id === l.id);
        return {
          id: l.id, name: l.name, sales: mine.length,
          kits: mine.reduce((a, s) => a + s.lines.reduce((b, x) => b + x.qty, 0), 0) - rets.filter((r) => r.lab_id === l.id).reduce((a, r) => a + r.lines.reduce((b, x) => b + x.qty, 0), 0),
          net: mine.reduce((a, s) => a + s.net_total, 0) - rets.filter((r) => r.lab_id === l.id).reduce((a, r) => a + r.total, 0),
          last_sale: all.filter((s) => s.lab_id === l.id).map((s) => s.sale_date).sort().pop() ?? null,
        };
      })
      .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name, "ar"))
      .slice(0, 10),
    months: months.map((m) => {
      const ms = all.filter((s) => s.sale_date >= firstMonth && s.sale_date.slice(0, 7) === m);
      const mr = allRets.filter((r) => r.date >= firstMonth && r.date.slice(0, 7) === m);
      const rv = mr.reduce((a, r) => a + r.total, 0), rc = mr.reduce((a, r) => a + r.cost_total, 0);
      return { m, net: ms.reduce((a, s) => a + s.net_total, 0) - rv, profit: ms.reduce((a, s) => a + s.net_total - s.cost_total, 0) - (rv - rc) };
    }),
    low: itemRows().filter((i) => i.is_active && i.quantity <= (i.min_qty ?? 3)).sort((a, b) => a.quantity - b.quantity).slice(0, 8)
      .map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, device: i.device_name })),
  };
}

// ── Storage (the space meter in Settings) ────────────────────────────────────

export interface StorageUsage { bytes: number; pct: number; sales: number; used: number; quota: number; large: boolean }
/** Space this station uses, and how full the browser's allowance for this site is (percent).
 *  In IndexedDB the allowance is the browser's quota; still on localStorage it is ~5 MB. */
export async function storageUsage(): Promise<StorageUsage> {
  const bytes = kvBytes("station.");
  const q = kvLarge() ? await storageQuota() : null;
  const used = q ? q.usage : kvBytes(""), quota = q ? q.quota : 5 * 1024 * 1024;
  return { bytes, sales: getSales().length, used, quota, large: kvLarge(), pct: Math.min(100, Math.round((used / quota) * 1000) / 10) };
}

/** Ask the browser to keep this site's storage permanently (never evicted under disk pressure). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
