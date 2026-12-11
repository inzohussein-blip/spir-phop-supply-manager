/** «مندوب»'s shared types, messages and its calls to the server (/api/rep), with the phone's outbox. */
export type Item = { id: string; name: string; device: string; price: number; pct: number; unit: string; inStock: boolean; stock?: "ok" | "low" | "out"; promo?: { buy: number; free: number } | null };
export type Order = { id: string; lab_name: string; lines: { name: string; qty: number }[]; notes: string | null; total: number; status: "new" | "accepted" | "done" | "rejected"; ref: string | null; reason?: string | null; created_at: string };
/** A lab as the rep sees it: the account, why it needs a visit, its installed devices. */
export type LabInfo = {
  balance: number; overdue: number; last_sale: string | null;
  invoices: { ref: string; date: string; total: number; remaining: number; overdue: boolean }[];
  due: string[]; units: { id: string; model: string; serial: string }[];
};
/** What the rep sent besides orders: a visit, money taken, a fault. */
export type RepEvent = {
  id: string; kind: "visit" | "payment" | "ticket"; lab_id: string | null; lab_name: string;
  data: { done?: boolean; note?: string; loc?: { lat: number; lng: number }; amount?: number; method?: "cash" | "transfer" | "cheque"; model?: string; problem?: string; urgent?: boolean };
  status: "new" | "confirmed" | "rejected" | "seen"; reason: string | null; ref: string | null; created_at: string;
};
export type Me = {
  company: string; rep: { name: string; phone: string; rate: number; target?: number; bonusRate?: number; plan?: Record<string, number[]> };
  labs: { id: string; name: string; phone: string }[]; items: Item[];
  prices: Record<string, Record<string, { price: number; pct: number }>>;
  commission: { month: string; sales: number; net: number; commission: number; base: string; returns?: number; collected?: number; target?: number; progress?: number; rate?: number; reached?: boolean } | null;
  orders: Order[];
  info?: Record<string, LabInfo | null>;
  allowLocation?: boolean;
  events?: RepEvent[];
};
/** The week as the company plans it (0 = Saturday). */
export const DAYS = ["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
export const todayIdx = () => (new Date().getDay() + 1) % 7;
export const STOCK: Record<"ok" | "low" | "out", [string, string]> = {
  ok: ["متوفر", "bg-emerald-50 text-emerald-700"], low: ["قليل", "bg-amber-50 text-amber-800"], out: ["نفد", "bg-gray-100 text-gray-600"],
};
export const EVENT_STATUS: Record<RepEvent["status"], [string, string]> = {
  new: ["بانتظار الشركة", "bg-sky-50 text-sky-700"], confirmed: ["أكّدته الشركة", "bg-teal-50 text-brand-dark"],
  rejected: ["مرفوض", "bg-red-50 text-red-700"], seen: ["اطّلعت عليه الشركة", "bg-gray-100 text-gray-600"],
};
export const KEY = "mandoob.code";
export const STATUS: Record<Order["status"], [string, string]> = {
  new: ["وصل للشركة", "bg-sky-50 text-sky-700"], accepted: ["قيد التجهيز", "bg-amber-50 text-amber-800"],
  done: ["صدرت فاتورته", "bg-teal-50 text-brand-dark"], rejected: ["مرفوض", "bg-gray-100 text-gray-600"],
};
export const ERR: Record<string, string> = {
  bad_code: "الرمز غير صحيح أو أوقفته الشركة — اطلب رمزاً من شركتك.",
  too_many: "محاولات كثيرة — انتظر 10 دقائق.",
  needs_db: "الشركة لم تجهّز اتصالها بعد — راجع شركتك.",
  unreachable: "لا يوجد اتصال بالإنترنت.",
  offline: "لا يوجد اتصال بالشركة — تُعرض آخر بيانات وصلت، وما ترسله يُحفظ على الهاتف ويُرسل تلقائياً عند عودة الاتصال.",
  disabled: "نافذة المندوب غير مفعّلة على هذا الموقع.",
  bad_lab: "اختر مختبراً من مختبراتك.",
  no_lines: "أضف مادة واحدة على الأقل.",
  bad_amount: "اكتب المبلغ المستلم.",
  bad_unit: "اختر الجهاز.",
  no_problem: "اكتب وصف العطل.",
};
export const field = "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-brand";

/** What the rep sends (an order, a visit, money taken, a fault): kept on the phone when it cannot reach the company. */
const WRITE_OPS = new Set(["order", "visit", "payment", "ticket"]);
export const OUTBOX_KEY = "mandoob.outbox.v1";
export const ME_CACHE_KEY = "mandoob.me.v1";
export const OUTBOX_EVENT = "mandoob-outbox";
export interface Pending { cid: string; op: string; code: string; body: Record<string, unknown>; at: number; error?: string }
const readJson = <T,>(k: string, d: T): T => { try { return (JSON.parse(localStorage.getItem(k) ?? "null") as T) ?? d; } catch { return d; } };
const writeJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } };
export const outbox = (): Pending[] => readJson<Pending[]>(OUTBOX_KEY, []);
const saveOutbox = (list: Pending[]) => { writeJson(OUTBOX_KEY, list); try { window.dispatchEvent(new Event(OUTBOX_EVENT)); } catch { /* not in a browser */ } };
/** The last «me» that arrived for this code (shown while there is no connection). */
export const cachedMe = (code: string): Me | null => { const c = readJson<{ code: string; me: Me } | null>(ME_CACHE_KEY, null); return c && c.code === code ? c.me : null; };
export const cacheMe = (code: string, me: Me) => writeJson(ME_CACHE_KEY, { code, me });

/** No answer, or the company's side failing for now (not a refusal): worth trying again later. */
const transient = (status: number, error: unknown) => status === 0 || status >= 500 || error === "unreachable";
async function call(code: string, op: string, body: Record<string, unknown>): Promise<{ status: number; r: Record<string, unknown> }> {
  try {
    const res = await fetch("/api/rep", { method: "POST", headers: { "content-type": "application/json" }, cache: "no-store", body: JSON.stringify({ op, code, ...body }) });
    return { status: res.status, r: (await res.json().catch(() => ({ ok: false, error: "unreachable" }))) as Record<string, unknown> };
  } catch { return { status: 0, r: { ok: false, error: "unreachable" } }; }
}

/** One call to the company. What the rep sends carries an id of its own, so a copy sent again after a
 *  lost answer is taken once; without a connection it waits on the phone (`queued`) and goes by itself. */
export async function api(code: string, op: string, body: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (!WRITE_OPS.has(op)) return (await call(code, op, body)).r;
  const cid = typeof body.cid === "string" ? body.cid : (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const payload = { ...body, cid };
  // Earlier ones first, so the company receives them in order.
  if (outbox().some((p) => p.code === code && !p.error)) await flushOutbox(code);
  const { status, r } = await call(code, op, payload);
  if (r.ok || !transient(status, r.error)) return r;
  saveOutbox([...outbox(), { cid, op, code, body: payload, at: Date.now() }]);
  return { ok: true, queued: true };
}

/** Send what waits on the phone (in order); stops at the first one that still cannot go. */
export async function flushOutbox(code: string): Promise<{ sent: number; left: number }> {
  let sent = 0;
  for (const p of outbox()) {
    if (p.code !== code || p.error) continue;
    const { status, r } = await call(code, p.op, p.body);
    if (!r.ok && transient(status, r.error)) break;
    // Taken, or refused for good (the lab no longer the rep's…): it leaves the queue; a refusal stays listed.
    saveOutbox(outbox().flatMap((x) => (x.cid !== p.cid ? [x] : r.ok ? [] : [{ ...x, error: String(r.error ?? "bad_request") }])));
    if (r.ok) sent++;
  }
  return { sent, left: outbox().filter((p) => p.code === code && !p.error).length };
}
export const dropPending = (cid: string) => saveOutbox(outbox().filter((p) => p.cid !== cid));
export const PENDING_LABEL: Record<string, string> = { order: "طلب", visit: "زيارة", payment: "دفعة", ticket: "بلاغ عطل" };

