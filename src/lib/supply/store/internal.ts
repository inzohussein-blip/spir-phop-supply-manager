"use client";

/** Helpers the store's parts share (form fields, stock movements, numbering) — not part of the store's API. Part of lib/supply/store (see store.ts). */

import { readLS, writeLS, newId, todayYmd } from "@/lib/local/util";
import { kvGet, kvSet } from "@/lib/local/kv";
import { K, type LineLot, type Lot, type Move, type MoveKind, type SaleLine, getDeviceTag, getDevices, getItems, getMoves } from "./base";

export type Res = { ok: boolean; error?: string };
export const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
export const n = (f: FormData, k: string) => {
  const v = Number(String(f.get(k) ?? "").replace(/,/g, ""));
  return Number.isFinite(v) ? v : 0;
};
export const round = (v: number) => Math.round(v);

export const deviceOf = (id?: string) => (id ? getDevices().find((d) => d.id === id) : undefined);

/** The device with this name — created when it is new. */
export function deviceId(name: string): string | undefined {
  if (!name) return undefined;
  const devices = getDevices();
  const found = devices.find((d) => d.name.toLowerCase() === name.toLowerCase());
  if (found) return found.id;
  const d = { id: newId(), name };
  writeLS(K.devices, [...devices, d]);
  return d.id;
}

// ── Items & stock ────────────────────────────────────────────────────────────
export function addMoves(moves: Omit<Move, "id" | "at">[]) {
  if (!moves.length) return;
  const at = Date.now();
  writeLS(K.moves, [...getMoves(), ...moves.map((m) => ({ ...m, id: newId(), at }))]);
}
export type Op = Omit<Move, "id" | "at">;
/** Write stock movements and move the items' balances with them. */
export function applyOps(ops: Op[]) {
  const real = ops.filter((o) => o.qty !== 0);
  if (!real.length) return;
  const delta = new Map<string, number>();
  for (const o of real) delta.set(o.itemId, (delta.get(o.itemId) ?? 0) + o.qty);
  writeLS(K.items, getItems().map((i) => (delta.get(i.id) ? { ...i, quantity: i.quantity + delta.get(i.id)! } : i)));
  addMoves(real);
}

/**
 * Take `qty` of an item from its batches, first expiring first (a batch chosen by hand first);
 * what is left has no batch.
 */
export function allocate(itemId: string, qty: number, free: Map<string, number>, lots: Lot[], prefer?: string): LineLot[] {
  const out: LineLot[] = [];
  let left = qty;
  const mine = lots.filter((l) => l.item_id === itemId && (free.get(l.id) ?? 0) > 0)
    .sort((a, b) => Number(b.id === prefer) - Number(a.id === prefer) || (a.expiry ?? "9999").localeCompare(b.expiry ?? "9999") || a.created_at - b.created_at);
  for (const l of mine) {
    if (left <= 0) break;
    const take = Math.min(left, free.get(l.id) ?? 0);
    if (take <= 0) continue;
    free.set(l.id, (free.get(l.id) ?? 0) - take);
    out.push({ lot_id: l.id, lot: l.lot, expiry: l.expiry, qty: take });
    left -= take;
  }
  return out;
}
/** The movements that take an invoice line out of the stock (or, with sign +1, bring it back). */
export function lineOps(l: SaleLine, sign: 1 | -1, extra: Partial<Op>): Op[] {
  const kind: MoveKind = sign > 0 ? "return" : l.is_free ? "free" : "sale";
  const lotted = (l.lots ?? []).reduce((a, x) => a + x.qty, 0);
  const ops: Op[] = (l.lots ?? []).map((x) => ({ itemId: l.item_id, qty: sign * x.qty, kind, unit_cost: l.unit_cost, lotId: x.lot_id, ...extra }));
  if (l.qty - lotted) ops.push({ itemId: l.item_id, qty: sign * (l.qty - lotted), kind, unit_cost: l.unit_cost, ...extra });
  return ops;
}

/**
 * The next number of a series on this device (invoices, receipts, returns, quotations): only this
 * device's own numbers count — other devices' carry their own letter.
 */
export function nextNumber(counterKey: string, used: { no: number; ref?: string }[], start: number): { no: number; ref: string } {
  const tag = getDeviceTag();
  const mine = used.filter((s) => (s.ref ?? "").startsWith(tag ? `${tag}-` : "") && (tag || !/^[A-Z0-9]{1,2}-/.test(s.ref ?? "")));
  const last = Math.max(start, Number(kvGet(counterKey)) || 0, ...mine.map((s) => s.no || 0));
  kvSet(counterKey, String(last + 1));
  return { no: last + 1, ref: tag ? `${tag}-${last + 1}` : String(last + 1) };
}

export const saleDate = (d?: string) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d ?? "")) ? String(d) : todayYmd());

/** The few station options the store needs (read here to keep prefs.ts free of the store). */
export function getPrefsLite(): { creditDays: number; trashDays: number } {
  const p = readLS<{ creditDays?: number; trashDays?: number }>(K.prefs, {});
  return { creditDays: Number.isFinite(Number(p.creditDays)) ? Math.max(0, Number(p.creditDays)) : 30, trashDays: Number.isFinite(Number(p.trashDays)) ? Math.max(0, Number(p.trashDays)) : 30 };
}
