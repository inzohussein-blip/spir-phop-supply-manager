"use client";

/**
 * Local, offline-first store for the Purchasing station. Everything lives in this browser's
 * storage (lib/local/kv). A purchase line may be linked to an item of the sales station: when the
 * purchase is received, its quantity goes into that item's stock (in its batch, with its expiry)
 * and the item's cost follows (Settings of the sales station → «ربط المشتريات بالمخزن»).
 */

import { kvGet, kvSet } from "@/lib/local/kv";
import { receiveStock, reverseReceipt, purchaseReceived, ensureStockItem } from "@/lib/supply/store";

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  note?: string;
}

export interface PurchaseItem {
  /** The device the material belongs to (the same devices as the sales station). */
  device?: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** The sales station item it restocks. */
  itemId?: string;
  lot?: string;
  expiry?: string;
  /** The sale price set with this entry (kept for the record; the item holds the price in use). */
  salePrice?: number;
}

export interface Purchase {
  id: string;
  created_at: number;
  date: string; // YYYY-MM-DD
  supplierId?: string;
  supplierName?: string;
  /** The supplier's own invoice number. */
  supplierRef?: string;
  items: PurchaseItem[];
  total: number;
  paid: boolean;
  notes?: string;
  /** Ordered and not received yet (from «اقتراح الشراء»): nothing is in stock until received. */
  ordered?: boolean;
}

export interface PurchasingSettings {
  orgName: string;
}

const K_SUP = "purchasing.suppliers.v1";
const K_PUR = "purchasing.purchases.v1";
const K_SET = "purchasing.settings.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = kvGet(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
/** Returns false when the browser refused the write (storage full or blocked). */
function write<T>(key: string, value: T): boolean {
  try {
    return kvSet(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

export function uid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// ── Suppliers ────────────────────────────────────────────────────────────────
/** The supplier of this name (case does not matter), added to the list when new. */
export function ensureSupplier(name: string): Supplier | null {
  const nm = name.trim().slice(0, 120);
  if (!nm) return null;
  const list = getSuppliers();
  const found = list.find((s) => s.name.toLowerCase() === nm.toLowerCase());
  if (found) return found;
  const s: Supplier = { id: uid(), name: nm };
  saveSuppliers([...list, s]);
  return s;
}
export function getSuppliers(): Supplier[] {
  return read<Supplier[]>(K_SUP, []);
}
export function saveSuppliers(s: Supplier[]): void {
  write(K_SUP, s);
}

// ── Purchases ────────────────────────────────────────────────────────────────
export function getPurchases(): Purchase[] {
  return read<Purchase[]>(K_PUR, []);
}
export function savePurchases(p: Purchase[]): void {
  write(K_PUR, p);
}
/** A new purchase (its id and time given here). */
export function makePurchase(v: Omit<Purchase, "id" | "created_at">): Purchase {
  return { id: uid(), created_at: Date.now(), ...v };
}
export function addPurchase(p: Purchase): boolean {
  return write(K_PUR, [p, ...getPurchases()]);
}
export function updatePurchase(p: Purchase): void {
  write(K_PUR, getPurchases().map((x) => (x.id === p.id ? p : x)));
}
export function deletePurchases(ids: string[]): void {
  const set = new Set(ids);
  // What a deleted purchase brought into the sales station's stock leaves it again.
  for (const id of set) if (purchaseReceived(id)) reverseReceipt(id);
  write(K_PUR, getPurchases().filter((p) => !set.has(p.id)));
}
/** Put a purchase's linked lines into the sales station's stock (once). Returns how many lines. */
export function stockIn(p: Purchase): number {
  if (p.ordered || purchaseReceived(p.id)) return 0;
  // A line names its item by device and name: found in the shared stock, or created there.
  const lines = p.items.filter((it) => it.qty > 0 && (it.itemId || it.name.trim()))
    .map((it) => ({ ...it, itemId: it.itemId || ensureStockItem(it.name, it.device ?? "", it.unitPrice, it.salePrice) || undefined }))
    .filter((it) => it.itemId);
  if (!lines.length) return 0;
  return receiveStock(lines.map((it) => ({ itemId: it.itemId!, qty: it.qty, unitCost: it.unitPrice, lot: it.lot, expiry: it.expiry })), { purchaseId: p.id, note: `مشتريات${p.supplierName ? ` — ${p.supplierName}` : ""}` });
}
/** An ordered purchase arrived: it is received and its linked lines go into the stock. */
export function receivePurchase(id: string): number {
  const p = getPurchase(id);
  if (!p || !p.ordered) return 0;
  const next = { ...p, ordered: false, date: new Date().toLocaleDateString("en-CA") };
  updatePurchase(next);
  return stockIn(next);
}
export const isStocked = (p: Purchase) => purchaseReceived(p.id);
export function getPurchase(id: string): Purchase | null {
  return getPurchases().find((p) => p.id === id) ?? null;
}

// ── Settings ─────────────────────────────────────────────────────────────────
export function getSettings(): PurchasingSettings {
  return read<PurchasingSettings>(K_SET, { orgName: "منظومة المشتريات" });
}
export function saveSettings(s: PurchasingSettings): void {
  write(K_SET, s);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function purchaseTotal(items: PurchaseItem[]): number {
  return items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.unitPrice || 0), 0);
}

// ── Backup ───────────────────────────────────────────────────────────────────
export interface PurchasingBackup {
  app: "spir-purchasing";
  version: 1;
  exported_at: string;
  suppliers: Supplier[];
  purchases: Purchase[];
  settings: PurchasingSettings;
}
export function exportBackup(): PurchasingBackup {
  return {
    app: "spir-purchasing",
    version: 1,
    exported_at: new Date().toISOString(),
    suppliers: getSuppliers(),
    purchases: getPurchases(),
    settings: getSettings(),
  };
}
export function importBackup(data: unknown): boolean {
  try {
    const b = data as Partial<PurchasingBackup>;
    if (!b || b.app !== "spir-purchasing" || !Array.isArray(b.purchases)) return false;
    if (b.suppliers) write(K_SUP, b.suppliers);
    if (b.purchases) write(K_PUR, b.purchases);
    if (b.settings) write(K_SET, b.settings);
    return true;
  } catch {
    return false;
  }
}
