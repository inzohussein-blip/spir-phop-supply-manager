import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { schemaFor, storeOf, targetForCode } from "@/lib/db/lab";
import { HUB_LID } from "./hub";
import { LabDbError, type Queryable } from "@/lib/sync/pg";

/**
 * The company's reps online («محطة المندوب» ↔ «مندوب»): what the station publishes (its reps with a
 * hash of each one's sign-in secret, the price list, each rep's labs and commission) and the orders
 * the reps send — all in the company's own database, never the site's.
 */

const DDL = `create table if not exists rep_state (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table if not exists rep_orders (
  id uuid primary key default gen_random_uuid(), rep_id text not null, rep_name text not null default '',
  lab_id text, lab_name text not null default '', lines jsonb not null default '[]'::jsonb, notes text,
  total numeric(14, 2) not null default 0, status text not null default 'new', ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists idx_rep_orders_rep on rep_orders (rep_id, created_at);
alter table rep_orders add column if not exists reason text;
create table if not exists rep_events (
  id uuid primary key default gen_random_uuid(), rep_id text not null, rep_name text not null default '',
  kind text not null, lab_id text, lab_name text not null default '', data jsonb not null default '{}'::jsonb,
  status text not null default 'new', reason text, ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists idx_rep_events_rep on rep_events (rep_id, created_at);
alter table rep_orders add column if not exists cid text;
alter table rep_events add column if not exists cid text;
create unique index if not exists uq_rep_orders_cid on rep_orders (rep_id, cid);
create unique index if not exists uq_rep_events_cid on rep_events (rep_id, cid);`;
const g = globalThis as unknown as { __repReady?: Map<string, Promise<void>> };
const ready = (g.__repReady ??= new Map());

export async function repStore(lid: string): Promise<Queryable & { tx: (fn: (c: { query: Queryable["query"]; exec(sql: string): Promise<void> }) => Promise<unknown>) => Promise<unknown> }> {
  // On the company's local copy: its own section of the local database.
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
export interface PubRep { id: string; name: string; phone: string; rate: number; labs: string[]; hash: string; active: boolean; target: number; bonusRate: number; plan: Record<string, number[]> }
export interface PubItem { id: string; name: string; device: string; price: number; pct: number; unit: string; inStock: boolean; stock: "ok" | "low" | "out"; promo: { buy: number; free: number } | null }
/** What a rep's phone shows of a lab: its account (balance, open invoices), why it needs a visit, its devices. */
export interface PubLabInfo {
  balance: number; overdue: number; last_sale: string | null;
  invoices: { ref: string; date: string; total: number; remaining: number; overdue: boolean }[];
  due: string[]; units: { id: string; model: string; serial: string }[];
}
export interface PubCommission { month: string; sales: number; net: number; returns: number; collected: number; commission: number; base: string; target: number; progress: number; rate: number; reached: boolean }
export interface PubState {
  company: string;
  reps: PubRep[];
  items: PubItem[];
  labs: { id: string; name: string; phone: string }[];
  /** A lab's own prices: labId → itemId → { price, pct }. */
  prices: Record<string, Record<string, { price: number; pct: number }>>;
  /** Each rep's month: repId → its figures. */
  commissions: Record<string, PubCommission>;
  /** labId → what the rep's phone shows of it. */
  info: Record<string, PubLabInfo>;
  /** The rep's phone may save where a visit was logged. */
  allowLocation: boolean;
  at: number;
}
const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export function cleanState(v: unknown): PubState | null {
  const x = v as Partial<PubState> | null;
  if (!x || typeof x !== "object" || !Array.isArray(x.reps)) return null;
  return {
    company: str(x.company, 120),
    reps: x.reps.slice(0, 200).map((r) => ({ id: str(r.id, 60), name: str(r.name, 80), phone: str(r.phone, 40), rate: Math.max(0, Math.min(100, num(r.rate))),
      labs: Array.isArray(r.labs) ? r.labs.slice(0, 2000).map((l) => str(l, 60)) : [], hash: /^[0-9a-f]{64}$/.test(String(r.hash)) ? String(r.hash) : "", active: r.active !== false,
      target: Math.max(0, num(r.target)), bonusRate: Math.max(0, Math.min(100, num(r.bonusRate))),
      plan: r.plan && typeof r.plan === "object" ? Object.fromEntries(Object.entries(r.plan).slice(0, 2000).map(([k, v]) => [str(k, 60), (Array.isArray(v) ? v : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7)])) : {} })).filter((r) => r.id && r.name),
    items: (Array.isArray(x.items) ? x.items : []).slice(0, 5000).map((i) => ({ id: str(i.id, 60), name: str(i.name, 160), device: str(i.device, 120), price: Math.max(0, num(i.price)), pct: Math.max(0, Math.min(100, num(i.pct))), unit: str(i.unit, 20), inStock: i.inStock !== false,
      stock: (["ok", "low", "out"].includes(String(i.stock)) ? i.stock : i.inStock === false ? "out" : "ok") as PubItem["stock"],
      promo: i.promo && num(i.promo.buy) > 0 && num(i.promo.free) > 0 ? { buy: Math.round(num(i.promo.buy)), free: Math.round(num(i.promo.free)) } : null })).filter((i) => i.id && i.name),
    labs: (Array.isArray(x.labs) ? x.labs : []).slice(0, 5000).map((l) => ({ id: str(l.id, 60), name: str(l.name, 160), phone: str(l.phone, 40) })).filter((l) => l.id && l.name),
    prices: x.prices && typeof x.prices === "object" ? x.prices : {},
    commissions: x.commissions && typeof x.commissions === "object" ? x.commissions : {},
    info: x.info && typeof x.info === "object" ? Object.fromEntries(Object.entries(x.info).slice(0, 5000).map(([k, v]) => [str(k, 60), {
      balance: num(v?.balance), overdue: num(v?.overdue), last_sale: v?.last_sale ? str(v.last_sale, 10) : null,
      invoices: (Array.isArray(v?.invoices) ? v.invoices : []).slice(0, 30).map((iv) => ({ ref: str(iv.ref, 40), date: str(iv.date, 10), total: num(iv.total), remaining: num(iv.remaining), overdue: iv.overdue === true })),
      due: (Array.isArray(v?.due) ? v.due : []).slice(0, 5).map((d) => str(d, 160)),
      units: (Array.isArray(v?.units) ? v.units : []).slice(0, 50).map((u) => ({ id: str(u.id, 60), model: str(u.model, 120), serial: str(u.serial, 60) })),
    }])) : {},
    allowLocation: x.allowLocation === true,
    at: Date.now(),
  };
}
export async function readState(q: Queryable): Promise<PubState | null> {
  const r = await q.query(`select value from rep_state where key = 'published'`);
  return (r.rows[0]?.value as PubState) ?? null;
}
export async function writeState(q: Queryable, s: PubState) {
  await q.query(`insert into rep_state (key, value, updated_at) values ('published', $1::jsonb, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify(s)]);
}

// ── A rep's sign-in code: the company, the rep, and a secret (only its hash is published) ─────
export const secretHash = (secret: string) => createHash("sha256").update(`spir-rep:${secret}`).digest("hex");
export function parseRepCode(code: unknown): { lid: string; repId: string; secret: string } | null {
  if (typeof code !== "string" || code.length > 400) return null;
  try {
    const [lid, repId, secret] = Buffer.from(code.trim(), "base64url").toString("utf8").split("~");
    return lid && repId && secret && secret.length >= 16 ? { lid, repId, secret } : null;
  } catch { return null; }
}
export function repMatches(rep: PubRep | undefined, secret: string): boolean {
  if (!rep || !rep.active || !rep.hash) return false;
  return timingSafeEqual(Buffer.from(rep.hash, "hex"), Buffer.from(secretHash(secret), "hex"));
}
