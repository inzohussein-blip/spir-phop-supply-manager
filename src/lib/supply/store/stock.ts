"use client";

/** Items and their stock: batches, stock entries and purchases received, the stocktake. Part of lib/supply/store (see store.ts). */

import { writeLS, newId, todayYmd } from "@/lib/local/util";
import { type CountLine, type Item, K, type LineLot, type Lot, type MoveKind, type SaleLine, getCounts, getDevices, getItems, getLots, getMoves, getSales } from "./base";
import { type Op, type Res, addMoves, allocate, applyOps, deviceId, n, t } from "./internal";

// ── Batches ──────────────────────────────────────────────────────────────────
/** Each batch's balance (the sum of its movements). */
export function lotBalances(moves = getMoves()): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of moves) if (x.lotId) m.set(x.lotId, (m.get(x.lotId) ?? 0) + (Number(x.qty) || 0));
  return m;
}
/** The batch with this number for an item — created when new (its expiry updated when given). */
export function ensureLot(itemId: string, lot: string, expiry?: string): string | undefined {
  const nm = lot.trim().slice(0, 60);
  if (!nm) return undefined;
  const ex = expiry && /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? expiry : undefined;
  const lots = getLots();
  const found = lots.find((l) => l.item_id === itemId && l.lot.toLowerCase() === nm.toLowerCase());
  if (found) {
    if (ex && ex !== found.expiry) writeLS(K.lots, lots.map((l) => (l.id === found.id ? { ...l, expiry: ex } : l)));
    return found.id;
  }
  const l: Lot = { id: newId(), item_id: itemId, lot: nm, expiry: ex, created_at: Date.now() };
  writeLS(K.lots, [...lots, l]);
  return l.id;
}
/** Each batch's purchase cost: the weighted average of what came into it. */
export function lotCosts(moves = getMoves()): Map<string, number> {
  const sum = new Map<string, [number, number]>();
  for (const m of moves) {
    if (m.kind !== "in" || !m.lotId || !(m.qty > 0) || m.unit_cost == null) continue;
    const [q, v] = sum.get(m.lotId) ?? [0, 0];
    sum.set(m.lotId, [q + m.qty, v + m.qty * Number(m.unit_cost)]);
  }
  return new Map([...sum].map(([id, [q, v]]) => [id, q ? Math.round(v / q) : 0]));
}
/**
 * The batches a sale would take, line by line (as `buildSale` takes them) — to warn before
 * selling from an expired batch. `giveBack`: an edited invoice's old lines.
 */
export function previewLots(lines: { itemId: string; qty: number; lotId?: string }[], giveBack: SaleLine[] = []): (LineLot & { item_id: string; item_name: string })[] {
  const free = lotBalances();
  for (const l of giveBack) for (const x of l.lots ?? []) free.set(x.lot_id, (free.get(x.lot_id) ?? 0) + x.qty);
  const lots = getLots();
  const names = new Map(getItems().map((i) => [i.id, i.name]));
  return lines.flatMap((l) => allocate(l.itemId, Math.round(Number(l.qty) || 0), free, lots, l.lotId).map((x) => ({ ...x, item_id: l.itemId, item_name: names.get(l.itemId) ?? "" })));
}
/** Write off a batch's stock («إتلاف»): all of it, or `qty`; kept as a loss in the movements. */
export function disposeLot(lotId: string, qty?: number, reason = "منتهي الصلاحية"): number {
  const lot = getLots().find((l) => l.id === lotId);
  if (!lot) return 0;
  const have = lotBalances().get(lotId) ?? 0;
  const n = Math.min(have, qty == null ? have : Math.max(0, Math.round(qty)));
  if (n <= 0) return 0;
  const it = getItems().find((i) => i.id === lot.item_id);
  applyOps([{ itemId: lot.item_id, qty: -n, kind: "adjust", unit_cost: it?.cost, lotId, dispose: true, note: `إتلاف — ${reason.trim().slice(0, 120) || "منتهي الصلاحية"} (لوت ${lot.lot})` }]);
  return n;
}
/** The material of this name under this device (case does not matter) — or none. */
export function findItem(name: string, deviceName: string): Item | undefined {
  const nm = name.trim().toLowerCase(), dn = deviceName.trim().toLowerCase();
  if (!nm) return undefined;
  const devs = new Map(getDevices().map((d) => [d.id, d.name.toLowerCase()]));
  return getItems().find((i) => i.name.toLowerCase() === nm && (devs.get(i.deviceId ?? "") ?? "") === dn);
}
/** A batch by its number for an item, or for this material of this device (case does not matter). */
export function findLot(item: string | { name: string; device: string }, lot: string): Lot | undefined {
  const ln = lot.trim().toLowerCase();
  const id = typeof item === "string" ? item : findItem(item.name, item.device)?.id;
  if (!id || !ln) return undefined;
  return getLots().find((l) => l.item_id === id && l.lot.toLowerCase() === ln);
}
/** Remember an item's GS1 product code (GTIN), so the next scan of its box finds it. */
export function setItemGtin(id: string, gtin: string): void {
  const g = gtin.replace(/\D/g, "").slice(0, 14);
  if (!g) return;
  writeLS(K.items, getItems().map((i) => (i.id === id ? { ...i, gtin: g } : i.gtin === g ? { ...i, gtin: undefined } : i)));
}
export const itemByGtin = (gtin: string) => { const g = gtin.replace(/\D/g, ""); return g ? getItems().find((i) => i.gtin === g || (i.gtin && i.gtin.padStart(14, "0") === g.padStart(14, "0"))) : undefined; };

/** An item's batches that still hold stock, first expiring first (with their balances). */
export function itemLots(itemId: string, bal = lotBalances()): (Lot & { balance: number })[] {
  return getLots().filter((l) => l.item_id === itemId).map((l) => ({ ...l, balance: bal.get(l.id) ?? 0 }))
    .filter((l) => l.balance > 0)
    .sort((a, b) => (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999") || a.created_at - b.created_at);
}



/** One row of the inventory entry matrix (updates when `id` is sent). */
export async function saveItem(f: FormData): Promise<Res> {
  const id = t(f, "id", 60);
  const name = t(f, "name", 160);
  if (!name) return { ok: false, error: "اسم المنتج مطلوب" };
  const dev = deviceId(t(f, "device", 120));
  const items = getItems();
  if (items.some((i) => i.id !== id && i.name.toLowerCase() === name.toLowerCase() && i.deviceId === dev)) return { ok: false, error: "هذا المنتج موجود لنفس القسم" };
  const v = {
    name,
    deviceId: dev,
    price: Math.max(0, n(f, "price")),
    discount_pct: Math.min(100, Math.max(0, n(f, "discount_pct"))),
    cost: Math.max(0, n(f, "cost")),
    unit: t(f, "unit", 20) || "قطعة",
    notes: t(f, "notes", 300) || undefined,
  };
  if (id) {
    writeLS(K.items, items.map((i) => (i.id === id ? { ...i, ...v } : i)));
  } else {
    const qty = Math.max(0, Math.round(n(f, "quantity")));
    const item: Item = { id: newId(), ...v, quantity: qty, is_active: true, ledger: true };
    writeLS(K.items, [...items, item]);
    if (qty > 0) addMoves([{ itemId: item.id, qty, kind: "in", unit_cost: v.cost, note: "رصيد افتتاحي" }]);
  }
  return { ok: true };
}

/** A stock entry: `qty` more of an item came in (optionally at a new cost), or a count adjustment. */
export async function addStock(f: FormData): Promise<Res> {
  const id = t(f, "item_id", 60);
  const qty = Math.round(n(f, "qty"));
  const kind: MoveKind = f.get("kind") === "adjust" ? "adjust" : "in";
  if (!id || !qty || (kind === "in" && qty < 0)) return { ok: false, error: "أدخل كمية صحيحة" };
  // A count adjustment («تسوية جرد −») takes away at most what the stock holds: never below zero.
  const have = getItems().find((i) => i.id === id)?.quantity ?? 0;
  if (kind === "adjust" && qty < 0 && have + qty < 0) return { ok: false, error: `لا يمكن أن تصبح الكمية أقل من صفر — المتوفر ${Math.max(0, have)}` };
  const costRaw = t(f, "unit_cost", 40);
  const cost = costRaw ? Math.max(0, n(f, "unit_cost")) : undefined;
  const lotId = kind === "in" ? ensureLot(id, t(f, "lot", 60), t(f, "expiry", 10)) : undefined;
  // Stock in at a price: the cost becomes the weighted average of what was there and what came in.
  const avg = (i: Item) => (kind === "in" && cost !== undefined ? (Math.max(0, i.quantity) + qty > 0 ? Math.round((Math.max(0, i.quantity) * i.cost + qty * cost) / (Math.max(0, i.quantity) + qty)) : cost) : i.cost);
  writeLS(K.items, getItems().map((i) => (i.id === id ? { ...i, quantity: i.quantity + qty, cost: avg(i) } : i)));
  addMoves([{ itemId: id, qty, kind, unit_cost: cost, note: t(f, "note", 200) || undefined, ...(lotId ? { lotId } : {}) }]);
  return { ok: true };
}

/**
 * Stock received from a purchase (المشتريات): each line adds to its item's balance (in its batch
 * when given) and the item's cost becomes the weighted average of the old and the new stock.
 */
export function receiveStock(lines: { itemId: string; qty: number; unitCost?: number; lot?: string; expiry?: string }[], meta: { purchaseId?: string; note: string }): number {
  const items = new Map(getItems().map((i) => [i.id, { ...i }]));
  const ops: Op[] = [];
  const cost = new Map<string, number>();
  for (const l of lines) {
    const it = items.get(l.itemId);
    const qty = Math.round(Number(l.qty) || 0);
    if (!it || qty <= 0) continue;
    const unit = l.unitCost != null && Number(l.unitCost) >= 0 ? Number(l.unitCost) : it.cost;
    const have = Math.max(0, it.quantity);
    const prev = it.cost;
    cost.set(it.id, have + qty > 0 ? Math.round((have * it.cost + qty * unit) / (have + qty)) : unit);
    it.quantity = have + qty; it.cost = cost.get(it.id)!; // later lines of the same item build on this one
    const lotId = l.lot ? ensureLot(it.id, l.lot, l.expiry) : undefined;
    ops.push({ itemId: it.id, qty, kind: "in", unit_cost: unit, ...(meta.purchaseId ? { purchaseId: meta.purchaseId, prev_cost: prev } : {}), note: meta.note, ...(lotId ? { lotId } : {}) });
  }
  applyOps(ops);
  if (cost.size) writeLS(K.items, getItems().map((i) => (cost.has(i.id) ? { ...i, cost: cost.get(i.id)! } : i)));
  return ops.length;
}
/**
 * The item of this name under this device (case does not matter), created when new — so whatever
 * the purchasing station (or «استلام بضاعة») receives lands in the shared stock without linking
 * by hand. A new item starts priced at its cost (no sale below cost) until its price is set.
 */
export function ensureStockItem(name: string, deviceName: string, unitCost: number, salePrice?: number): string | null {
  const nm = name.trim().slice(0, 160);
  if (!nm) return null;
  const dn = deviceName.trim().slice(0, 120);
  const devs = getDevices();
  const dev = dn ? devs.find((d) => d.name.toLowerCase() === dn.toLowerCase())?.id ?? deviceId(dn) : undefined;
  const items = getItems();
  const found = items.find((i) => i.name.toLowerCase() === nm.toLowerCase() && (i.deviceId ?? "") === (dev ?? ""));
  if (found) {
    if (!found.is_active) writeLS(K.items, items.map((i) => (i.id === found.id ? { ...i, is_active: true } : i)));
    return found.id;
  }
  const cost = Math.max(0, Math.round(Number(unitCost) || 0));
  const price = salePrice != null && Number(salePrice) > 0 ? Math.round(Number(salePrice)) : cost;
  const item: Item = { id: newId(), name: nm, deviceId: dev, price, discount_pct: 0, cost, quantity: 0, unit: "قطعة", is_active: true, ledger: true };
  writeLS(K.items, [...items, item]);
  return item.id;
}

/**
 * A purchase deleted (or edited): what it brought in and is still in leaves the stock again — the
 * net of its moves, so a purchase edited before is not taken out twice — and each item's average
 * cost goes back to what it was without it (else every later sale's profit is wrong).
 */
/** Items these purchases brought in that have since been sold (taking them out would leave less than nothing). */
export function receiptShortfall(purchaseIds: string[]): string[] {
  const set = new Set(purchaseIds);
  const need = new Map<string, number>();
  for (const m of getMoves()) if (m.purchaseId && set.has(m.purchaseId) && (m.kind === "in" || m.kind === "adjust")) need.set(m.itemId, (need.get(m.itemId) ?? 0) + m.qty);
  return getItems().filter((i) => (need.get(i.id) ?? 0) > 0 && i.quantity < (need.get(i.id) ?? 0)).map((i) => `${i.name} (المتوفر ${i.quantity} من ${need.get(i.id)})`);
}
export function reverseReceipt(purchaseId: string, note = "حذف عملية شراء"): number {
  const net = new Map<string, { itemId: string; lotId?: string; unit_cost?: number; qty: number }>();
  for (const m of getMoves()) {
    if (m.purchaseId !== purchaseId || (m.kind !== "in" && m.kind !== "adjust")) continue;
    const k = `${m.itemId}|${m.lotId ?? ""}|${m.unit_cost ?? ""}`;
    const v = net.get(k) ?? { itemId: m.itemId, lotId: m.lotId, unit_cost: m.unit_cost, qty: 0 };
    v.qty += m.qty; net.set(k, v);
  }
  const ops = [...net.values()].filter((v) => v.qty > 0)
    .map((v) => ({ itemId: v.itemId, qty: -v.qty, kind: "adjust" as const, unit_cost: v.unit_cost, lotId: v.lotId, purchaseId, note }));
  if (!ops.length) return 0;
  const moves = getMoves();
  const before = new Map(getItems().map((i) => [i.id, i]));
  // The cost the item had before this purchase, when nothing else came in since: put back exactly.
  // (Its latest entry is the one in the stock — an edited purchase came in again; another entry since
  // then counts unless that purchase was undone too.)
  const undone = (pid: string, itemId: string) => moves.filter((m) => m.purchaseId === pid && m.itemId === itemId).reduce((a, m) => a + m.qty, 0) <= 0;
  const exact = (itemId: string): number | undefined => {
    const mine = moves.filter((m) => m.purchaseId === purchaseId && m.itemId === itemId && m.kind === "in").sort((a, b) => a.at - b.at);
    const cur = mine[mine.length - 1];
    if (!cur || cur.prev_cost == null) return undefined;
    const later = moves.some((m) => m.itemId === itemId && m.kind === "in" && m.purchaseId !== purchaseId && m.at > cur.at && !(m.purchaseId && undone(m.purchaseId, itemId)));
    return later ? undefined : cur.prev_cost;
  };
  applyOps(ops);
  writeLS(K.items, getItems().map((i) => {
    const out = ops.filter((o) => o.itemId === i.id);
    if (!out.length) return i;
    return { ...i, cost: exact(i.id) ?? costWithout(before.get(i.id) ?? i, out.map((o) => ({ qty: -o.qty, unit: o.unit_cost }))) };
  }));
  return ops.length;
}
/** The average cost of an item once `out` (quantities at their purchase price) leaves its stock. */
function costWithout(it: Pick<Item, "quantity" | "cost">, out: { qty: number; unit?: number }[]): number {
  const have = Math.max(0, it.quantity);
  const qty = out.reduce((a, o) => a + o.qty, 0);
  const value = out.reduce((a, o) => a + o.qty * (o.unit ?? it.cost), 0);
  const left = have - qty;
  if (left <= 0) return it.cost; // nothing left: the last cost stays as the item's reference
  return Math.max(0, Math.round((have * it.cost - value) / left));
}
/** Whether a purchase's stock is in (received and not taken back). */
export const purchaseReceived = (purchaseId: string) => getMoves().filter((m) => m.purchaseId === purchaseId).reduce((a, m) => a + m.qty, 0) > 0;

// ── Stocktake («الجرد») ───────────────────────────────────────────────────────
/** Save a count: every counted quantity that differs becomes an adjustment (in its batch). */
export async function saveCount(input: { date?: string; note?: string; lines: { item_id: string; lot_id?: string; counted: number; whole?: boolean }[] }): Promise<{ ok: boolean; id?: string; error?: string }> {
  // Counted against the balances as the movement history makes them: one saved on an item may still be
  // a value another device overwrote in the sync (the difference would then be recorded wrong).
  reconcileStock();
  const items = new Map(getItems().map((i) => [i.id, i]));
  const bal = lotBalances();
  const allLots = getLots();
  const lots = new Map(allLots.map((l) => [l.id, l]));
  const id = newId();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(input.date ?? "")) ? String(input.date) : todayYmd();
  const lines: CountLine[] = [];
  const ops: Op[] = [];
  for (const l of input.lines ?? []) {
    const it = items.get(l.item_id);
    const counted = Math.round(Number(l.counted));
    if (!it || !Number.isFinite(counted) || counted < 0) continue;
    const lot = l.lot_id ? lots.get(l.lot_id) : undefined;
    // Without a batch: the stock not in any batch (the item's balance minus its batches).
    const inLots = allLots.filter((x) => x.item_id === it.id).reduce((a, x) => a + Math.max(0, bal.get(x.id) ?? 0), 0);
    // A whole-item count (batches not counted apart): against the item's whole balance.
    const system = lot ? bal.get(lot.id) ?? 0 : l.whole ? it.quantity : it.quantity - inLots;
    const diff = counted - system;
    lines.push({ item_id: it.id, item_name: it.name, lot_id: lot?.id, lot: lot?.lot, system, counted, diff, value: diff * it.cost });
    if (diff) ops.push({ itemId: it.id, qty: diff, kind: "adjust", unit_cost: it.cost, countId: id, note: `جرد ${date}`, ...(lot ? { lotId: lot.id } : {}) });
  }
  if (!lines.length) return { ok: false, error: "أدخل الكمية المعدودة لمنتج واحد على الأقل" };
  applyOps(ops);
  writeLS(K.counts, [...getCounts(), { id, date, note: String(input.note ?? "").trim().slice(0, 300) || null, lines, created_at: Date.now() }]);
  return { ok: true, id };
}
export const lastCountDate = () => getCounts().map((c) => c.date).sort().pop() ?? null;

/**
 * Recompute each item's balance from its stock movements. Movements are separate records, so
 * when the company's devices sync, every device ends up with all of them; the balance saved on
 * the item is one value, which the last device to sync would otherwise overwrite (two devices
 * selling the same kit offline would lose one of the sales). Items from before this existed are
 * adopted when their history already adds up to their balance; the others are left as they are.
 * Returns how many balances changed.
 */
export function reconcileStock(): number {
  const items = getItems();
  if (!items.length) return 0;
  const sum = new Map<string, number>();
  for (const m of getMoves()) sum.set(m.itemId, (sum.get(m.itemId) ?? 0) + (Number(m.qty) || 0));
  let changed = 0, touched = false;
  const next = items.map((i) => {
    const total = sum.get(i.id) ?? 0;
    if (!i.ledger) {
      if (total !== i.quantity) return i;
      touched = true;
      return { ...i, ledger: true };
    }
    if (total === i.quantity) return i;
    changed++; touched = true;
    return { ...i, quantity: total };
  });
  if (touched) writeLS(K.items, next);
  return changed;
}
/** At or below its minimum (active items only). */
export const lowStock = (i: Item) => i.is_active && i.quantity <= (i.min_qty ?? 3);
/** The stock page's per-item fields: alert minimum and expiry (null clears). */
export async function setItemStockInfo(id: string, v: { min_qty?: number | null; expiry?: string | null; pack?: number | null }): Promise<void> {
  writeLS(K.items, getItems().map((i) => {
    if (i.id !== id) return i;
    const next = { ...i };
    if (v.min_qty !== undefined) next.min_qty = v.min_qty == null || !Number.isFinite(v.min_qty) ? undefined : Math.max(0, Math.round(v.min_qty));
    if (v.expiry !== undefined) next.expiry = v.expiry && /^\d{4}-\d{2}-\d{2}$/.test(v.expiry) ? v.expiry : undefined;
    if (v.pack !== undefined) next.pack = v.pack != null && Number.isFinite(v.pack) && v.pack > 1 ? Math.min(10000, Math.round(v.pack)) : undefined;
    return next;
  }));
}
/** The sale price, discount and note of an item (only the fields given change). */
export function setItemPricing(id: string, v: { price?: number; discount_pct?: number; notes?: string }): void {
  writeLS(K.items, getItems().map((i) => {
    if (i.id !== id) return i;
    const next = { ...i };
    if (v.price !== undefined && Number.isFinite(v.price)) next.price = Math.max(0, Math.round(v.price));
    if (v.discount_pct !== undefined && Number.isFinite(v.discount_pct)) next.discount_pct = Math.min(100, Math.max(0, v.discount_pct));
    if (v.notes !== undefined) next.notes = v.notes.trim().slice(0, 300) || undefined;
    return next;
  }));
}
export async function setItemActive(id: string, active: boolean): Promise<void> {
  writeLS(K.items, getItems().map((i) => (i.id === id ? { ...i, is_active: active } : i)));
}
/** Delete an item that was never sold; a sold item is hidden instead (its invoices keep it). */
export async function deleteItem(id: string): Promise<{ ok: boolean; hidden?: boolean }> {
  if (getSales().some((s) => s.lines.some((l) => l.item_id === id))) {
    await setItemActive(id, false);
    return { ok: true, hidden: true };
  }
  writeLS(K.items, getItems().filter((i) => i.id !== id));
  writeLS(K.moves, getMoves().filter((m) => m.itemId !== id));
  return { ok: true };
}
