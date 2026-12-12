"use client";

/**
 * «صفحة الطلب»: the shop's public order page, from the orders station's side — publishing what the
 * customers see, bringing their orders in as «جديد» orders here, and telling the page where each
 * order is so the customer can follow it. Works for a company activated with its code and linked to
 * its own database (or on the company's local copy, over the office network).
 */

import { readLS, writeLS } from "@/lib/local/util";
import { getSettings, itemRows, getItems, lowStock } from "@/lib/supply/store";
import { getOrdersSettings, getPlatforms, saveOrder, getOrders, OK, type Order, type OrderStatus } from "./store";

export interface ShopConfig {
  /** The secret in the shop's link (only its hash goes online). A new one → the old link stops. */
  secret: string;
  open: boolean;
  /** Customers may send product / cart links (not only the products in stock). */
  links: boolean;
  /** A line shown on the page (working hours, how to pay…). */
  note: string;
  /** Hide the products in stock (a page that only buys from suppliers). */
  hideStock: boolean;
  published_at?: number;
  /** The company id the link carries (from the last publish). */
  lid?: string;
  pulled_at?: number;
}
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
const newSecret = () => { const b = new Uint8Array(24); crypto.getRandomValues(b); return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join(""); };

export function getShopConfig(): ShopConfig {
  const s = readLS<Partial<ShopConfig>>(OK.shop, {});
  const cfg: ShopConfig = { secret: s.secret && s.secret.length >= 16 ? s.secret : newSecret(), open: s.open !== false, links: s.links !== false, note: String(s.note ?? "").slice(0, 600), hideStock: s.hideStock === true, published_at: s.published_at, lid: s.lid, pulled_at: s.pulled_at };
  if (!s.secret) writeLS(OK.shop, cfg);
  return cfg;
}
export function saveShopConfig(v: Partial<ShopConfig>) { writeLS(OK.shop, { ...getShopConfig(), ...v }); }
/** A new link: the old one stops working at the next publish. */
export function renewShopLink() { saveShopConfig({ secret: newSecret() }); }

const localHubKey = () => { try { return localStorage.getItem("lab-hub-key") ?? ""; } catch { return ""; } };
async function call(op: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const proof = await (await import("@/lib/license/client")).licenseProof().catch(() => null);
  const who = proof ?? (localHubKey() ? { hub: localHubKey() } : null);
  if (!who) return { ok: false, error: "no_code" };
  try {
    const r = await fetch("/api/shop-admin", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify({ op, ...who, ...body }) });
    return (await r.json().catch(() => ({ ok: false, error: "unreachable" }))) as Record<string, unknown>;
  } catch { return { ok: false, error: "unreachable" }; }
}
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The shop's link (known once the page was published from this company). */
export function shopLink(cfg = getShopConfig()): string | null {
  if (!cfg.lid) return null;
  return `${window.location.origin}/shop?k=${b64url(`${cfg.lid}~${cfg.secret}`)}`;
}

// ── Product photos (shown on the order page) ─────────────────────────────────
/** The products' photos: item id → a small JPEG (data URL). Kept apart from the items so the sales station stays light. */
export const getPhotos = () => readLS<Record<string, string>>(OK.photos, {});
export function setPhoto(itemId: string, dataUrl: string | null) {
  const all = { ...getPhotos() };
  if (dataUrl) all[itemId] = dataUrl; else delete all[itemId];
  writeLS(OK.photos, all);
}
/** A chosen picture made small for the page: ≤ 480px, JPEG on white, about 20–60 KB. */
export async function productPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/jpeg", 0.8);
    for (const q of [0.65, 0.5]) if (out.length > MAX_PHOTO) out = c.toDataURL("image/jpeg", q);
    if (out.length > MAX_PHOTO) throw new Error("too_big");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** The largest photo the page takes (as a data URL). */
export const MAX_PHOTO = 110_000;

/** Send the shop's page: its name, products in stock and prices (with their photos), the suppliers, the delivery fees. */
export async function publishShop(): Promise<{ ok: boolean; error?: string }> {
  const cfg = getShopConfig();
  const st = getSettings();
  const os = getOrdersSettings();
  const raw = new Map(getItems().map((i) => [i.id, i]));
  const allPhotos = getPhotos();
  const photos: Record<string, string> = {};
  const items = cfg.hideStock ? [] : await Promise.all(itemRows().filter((i) => i.is_active && i.price > 0).map(async (i) => {
    const it = raw.get(i.id);
    const ph = allPhotos[i.id];
    if (ph) photos[i.id] = ph;
    return { id: i.id, name: i.name, section: i.device_name ?? "", price: Math.round(i.price * (1 - (i.discount_pct || 0) / 100)), stock: i.quantity <= 0 ? "out" : it && lowStock(it) ? "low" : "ok", ...(ph ? { img: (await sha(ph)).slice(0, 12) } : {}) };
  }));
  const state = {
    hash: await sha(`spir-shop:${cfg.secret}`), open: cfg.open, name: st.companyName, phone: st.phone, note: cfg.note,
    items, platforms: getPlatforms().filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, currency: p.currency, country: p.country })),
    delivery: { home: os.homeCity, homeFee: os.deliveryBaghdad, otherFee: os.deliveryOther }, depositPct: os.depositPct, links: cfg.links,
  };
  const r = await call("publish", { state, photos });
  if (r.ok) saveShopConfig({ published_at: Date.now(), lid: String(r.lid ?? cfg.lid ?? "") || undefined });
  return { ok: !!r.ok, error: r.ok ? undefined : String(r.error ?? "db") };
}

interface ShopOrderRow {
  id: string; name: string; phone: string; city: string; address: string; notes: string | null; cart_url: string | null;
  lines: { itemId: string; name: string; qty: number; price: number; options?: string }[];
  links: { url: string; qty: number; options?: string; platformId?: string | null }[];
}
/** Bring the customers' new orders in (each becomes a «جديد» order here, once). */
export async function pullShopOrders(): Promise<{ ok: boolean; added: number; error?: string }> {
  const r = await call("orders");
  if (!r.ok) return { ok: false, added: 0, error: String(r.error ?? "db") };
  const have = new Set(getOrders().map((o) => o.shopId).filter(Boolean));
  const items = new Set(getItems().map((i) => i.id));
  let added = 0;
  for (const x of (r.orders as ShopOrderRow[]) ?? []) {
    if (have.has(x.id)) { void call("status", { id: x.id, status: "taken" }); continue; }
    const stock = (x.lines ?? []).filter((l) => items.has(l.itemId));
    const links = x.links ?? [];
    const source = links.length || x.cart_url ? "link" : "stock";
    const res = saveOrder({
      source, channel: "shop", shopId: x.id, notes: x.notes ?? "", cartUrl: x.cart_url ?? undefined,
      customer: { name: x.name, phone: x.phone, city: x.city, address: x.address },
      lines: [
        ...stock.map((l) => ({ kind: "stock" as const, itemId: l.itemId, name: l.name, qty: l.qty, unitPrice: l.price, options: l.options })),
        ...links.map((l) => ({ kind: "ext" as const, name: "", url: l.url, qty: l.qty, unitPrice: 0, options: l.options, platformId: l.platformId ?? undefined })),
      ],
    });
    if (res.ok) {
      added++;
      const o = getOrders().find((y) => y.id === res.id);
      void call("status", { id: x.id, status: "taken", ref: o?.ref });
    }
  }
  saveShopConfig({ pulled_at: Date.now() });
  return { ok: true, added };
}

/** Tell the page where an order is (the customer follows it by phone). */
export async function pushStatus(o: Order): Promise<void> {
  if (!o.shopId) return;
  const status: OrderStatus | "taken" = o.status === "new" ? "taken" : o.status;
  await call("status", { id: o.shopId, status, ref: o.ref });
}

export const SHOP_ERRORS: Record<string, string> = {
  no_code: "صفحة الطلب تعمل للشركة المفعّلة برمزها (أو على النسخة المحلية مع مفتاح الشبكة).",
  needs_db: "اربط قاعدة بيانات الشركة الخاصة أولاً (من «محطة المزامنة» أو صفحة الرموز).",
  unreachable: "لا اتصال بالخادم — تحقّق من الإنترنت.",
  disabled: "صفحة الطلب غير مفعّلة على هذا الموقع.",
  bad_hub_key: "مفتاح الشبكة المحلية غير صحيح.",
};
