import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { schemaFor, storeOf, targetForCode } from "@/lib/db/lab";
import { HUB_LID } from "@/lib/reps/hub";
import { LabDbError, type Queryable } from "@/lib/sync/pg";

/**
 * «صفحة الطلب» online: the shop's public order page. The orders station publishes what the
 * customer may see (the shop's name, its products in stock with their prices, the online suppliers
 * it buys from, the delivery fees) and receives the orders customers send — all in the company's
 * own database, never the site's. A customer only reaches it with the shop's link, which carries
 * the company and a secret whose hash alone is published.
 */

const DDL = `create table if not exists shop_state (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table if not exists shop_orders (
  id uuid primary key default gen_random_uuid(), cid text,
  name text not null default '', phone text not null default '', city text not null default '', address text not null default '',
  lines jsonb not null default '[]'::jsonb, links jsonb not null default '[]'::jsonb, cart_url text, notes text,
  total numeric(14, 2) not null default 0, status text not null default 'new', ref text, reason text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index if not exists uq_shop_orders_cid on shop_orders (cid);
create index if not exists idx_shop_orders_phone on shop_orders (phone, created_at);`;
const g = globalThis as unknown as { __shopReady?: Map<string, Promise<void>> };
const ready = (g.__shopReady ??= new Map());

export type ShopStore = Queryable & { tx: (fn: (c: { query: Queryable["query"]; exec(sql: string): Promise<void> }) => Promise<unknown>) => Promise<unknown> };
export async function shopStore(lid: string): Promise<ShopStore> {
  const t = lid === HUB_LID ? { where: { schema: schemaFor(lid) }, key: `${lid}:local` } : await targetForCode(lid);
  if (!t.where) throw new LabDbError("needs_db", "the company has no database of its own yet");
  const store = await storeOf(t.where);
  let p = ready.get(t.key);
  if (!p) {
    p = store.tx((c) => c.exec(DDL)).then(() => undefined);
    p.catch(() => ready.delete(t.key));
    ready.set(t.key, p);
  }
  await p;
  return store as never;
}

// ── What the station publishes ────────────────────────────────────────────────
/** `img`: the version of its photo (the photo itself is kept apart and fetched on its own). */
export interface ShopItem { id: string; name: string; section: string; price: number; stock: "ok" | "low" | "out"; img?: string }
export interface ShopPlatform { id: string; name: string; currency: string; country: string }
export interface ShopState {
  hash: string;
  open: boolean;
  name: string;
  phone: string;
  note: string;
  items: ShopItem[];
  platforms: ShopPlatform[];
  delivery: { home: string; homeFee: number; otherFee: number };
  depositPct: number;
  /** Let customers send product / cart links. */
  links: boolean;
  at: number;
}
const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export function cleanShop(v: unknown): ShopState | null {
  const x = v as Partial<ShopState> | null;
  if (!x || typeof x !== "object" || !/^[0-9a-f]{64}$/.test(String(x.hash))) return null;
  return {
    hash: String(x.hash), open: x.open !== false, name: str(x.name, 120), phone: str(x.phone, 40), note: str(x.note, 600),
    items: (Array.isArray(x.items) ? x.items : []).slice(0, 5000).map((i) => ({ id: str(i.id, 60), name: str(i.name, 160), section: str(i.section, 120), price: Math.max(0, Math.round(num(i.price))),
      stock: (["ok", "low", "out"].includes(String(i.stock)) ? i.stock : "ok") as ShopItem["stock"],
      ...(/^[0-9a-f]{6,64}$/.test(String(i.img ?? "")) ? { img: String(i.img) } : {}) })).filter((i) => i.id && i.name),
    platforms: (Array.isArray(x.platforms) ? x.platforms : []).slice(0, 100).map((p) => ({ id: str(p.id, 60), name: str(p.name, 80), currency: str(p.currency, 3), country: str(p.country, 40) })).filter((p) => p.id && p.name),
    delivery: { home: str(x.delivery?.home, 40), homeFee: Math.max(0, Math.round(num(x.delivery?.homeFee))), otherFee: Math.max(0, Math.round(num(x.delivery?.otherFee))) },
    depositPct: Math.max(0, Math.min(100, num(x.depositPct))),
    links: x.links !== false,
    at: Date.now(),
  };
}
export async function readShop(q: Queryable): Promise<ShopState | null> {
  const r = await q.query(`select value from shop_state where key = 'published'`);
  return (r.rows[0]?.value as ShopState) ?? null;
}
export async function writeShop(q: Queryable, s: ShopState) {
  await q.query(`insert into shop_state (key, value, updated_at) values ('published', $1::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify(s)]);
}

// ── Product photos: one row each, so the page fetches them one by one (and browsers cache them) ──
const PHOTO = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
/** The photos sent with a publish, for the products the page shows. */
export function cleanPhotos(v: unknown, s: ShopState): Record<string, string> {
  const ids = new Set(s.items.filter((i) => i.img).map((i) => i.id));
  const out: Record<string, string> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, url] of Object.entries(v as Record<string, unknown>)) {
    if (ids.has(id) && typeof url === "string" && url.length <= 150_000 && PHOTO.test(url)) out[id] = url;
  }
  return out;
}
export async function writePhotos(q: Queryable, photos: Record<string, string>) {
  const ids = Object.keys(photos);
  await q.query(`delete from shop_state where key like 'photo:%' and not (substr(key, 7) = any($1::text[]))`, [ids]);
  for (const id of ids) {
    await q.query(`insert into shop_state (key, value, updated_at) values ($1, to_jsonb($2::text), now())
      on conflict (key) do update set value = excluded.value, updated_at = now() where shop_state.value is distinct from excluded.value`, [`photo:${id}`, photos[id]]);
  }
}
/** One product's photo, as bytes and their type. */
export async function readPhoto(q: Queryable, id: string): Promise<{ type: string; bytes: Buffer } | null> {
  const r = await q.query(`select value #>> '{}' as url from shop_state where key = $1`, [`photo:${id}`]);
  const m = PHOTO.exec(String(r.rows[0]?.url ?? ""));
  return m ? { type: `image/${m[1]}`, bytes: Buffer.from(m[2], "base64") } : null;
}

// ── The shop's link: the company and a secret (only its hash is published) ─────
export const shopHash = (secret: string) => createHash("sha256").update(`spir-shop:${secret}`).digest("hex");
export function parseShopKey(key: unknown): { lid: string; secret: string } | null {
  if (typeof key !== "string" || key.length > 400) return null;
  try {
    const [lid, secret] = Buffer.from(key.trim(), "base64url").toString("utf8").split("~");
    return lid && secret && secret.length >= 16 ? { lid, secret } : null;
  } catch { return null; }
}
export function shopMatches(s: ShopState | null, secret: string): boolean {
  if (!s || !s.hash) return false;
  return timingSafeEqual(Buffer.from(s.hash, "hex"), Buffer.from(shopHash(secret), "hex"));
}
