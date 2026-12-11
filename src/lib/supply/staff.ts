"use client";

/**
 * Staff sign-in and permissions («الموظفون والصلاحيات»), switched on in the station's settings:
 * each employee has a PIN (kept only as a salted hash) and a set of permissions; the station
 * asks for the PIN when it opens and after being idle, and hides what the employee may not use.
 * While it is on, what each employee changes is written to the activity log («سجل النشاط»),
 * read from the station's own saves (lib/local/kv), so nothing is missed.
 */

import { readLS, writeLS, newId } from "@/lib/local/util";
import { kvGet, kvSet, kvFlush, onKvChange } from "@/lib/local/kv";
import { getPrefs } from "./prefs";
import { money } from "@/lib/utils";

export type Perm = "sell" | "invoices" | "money" | "prices" | "stock" | "service" | "reports" | "settings";
export const PERMS: [Perm, string, string][] = [
  ["sell", "البيع", "لوحة البيع وعروض الأسعار وطلبات المندوب"],
  ["invoices", "تعديل وحذف الفواتير", "تعديل فاتورة محفوظة، إلغاؤها، حذفها، سلة المحذوفات"],
  ["money", "الديون والتحصيل", "سندات القبض والمرتجعات وكشوف الحساب"],
  ["prices", "المواد والأسعار", "تعديل الأسعار والخصومات والأسعار الخاصة والعروض"],
  ["stock", "المخزن", "الاستلام والجرد واقتراح الشراء"],
  ["service", "الصيانة", "أجهزة المختبرات والصيانة والأعطال"],
  ["reports", "التقارير والأرباح", "اللوحة العامة والتقارير والكلفة والأرباح وتوقّع الحاجة"],
  ["settings", "الإعدادات والموظفون", "الإعدادات، الموظفون، سجل النشاط"],
];
export const ALL_PERMS = PERMS.map(([p]) => p);
export interface StaffUser { id: string; name: string; salt: string; pin: string; perms: Perm[]; active: boolean; created_at: number }
export interface AuditEntry { id: string; at: number; user: string; user_id: string; action: string; detail: string }

const K_STAFF = "station.staff.v1";
const K_SESSION = "station.session.v1"; // this device only (kv DEVICE_ONLY)
export const K_AUDIT = "station.audit.v1";
const AUDIT_MAX = 5000;
export const STAFF_EVENT = "lab-staff";

export const getStaff = () => readLS<StaffUser[]>(K_STAFF, []);
export const getAudit = () => readLS<AuditEntry[]>(K_AUDIT, []);

async function hash(salt: string, pin: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${pin}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const validPin = (pin: string) => /^\d{4,8}$/.test(pin);
const notify = () => { try { window.dispatchEvent(new Event(STAFF_EVENT)); } catch { /* ignore */ } };

export async function saveStaff(v: { id?: string; name: string; pin?: string; perms: Perm[]; active?: boolean }): Promise<{ ok: boolean; id?: string; error?: string }> {
  const name = v.name.trim().slice(0, 60);
  if (!name) return { ok: false, error: "اكتب اسم الموظف" };
  const staff = getStaff();
  if (staff.some((u) => u.id !== v.id && u.name === name)) return { ok: false, error: "يوجد موظف بهذا الاسم" };
  const old = v.id ? staff.find((u) => u.id === v.id) : undefined;
  const perms = [...new Set(v.perms.filter((p) => ALL_PERMS.includes(p)))];
  if (!old && !validPin(v.pin ?? "")) return { ok: false, error: "الرمز من 4 إلى 8 أرقام" };
  if (v.pin && !validPin(v.pin)) return { ok: false, error: "الرمز من 4 إلى 8 أرقام" };
  const next = staff.map((u) => (u.id === old?.id ? { ...u, name, perms, active: v.active !== false } : u));
  // Someone must stay able to open the settings.
  const admins = (old ? next : [...next, { perms, active: true } as StaffUser]).filter((u) => u.active && u.perms.includes("settings"));
  if (admins.length === 0) return { ok: false, error: "يجب أن يبقى موظف واحد على الأقل بصلاحية «الإعدادات»" };
  let pinFields = {};
  if (v.pin) {
    const salt = newId();
    if (await pinTaken(v.pin, old?.id)) return { ok: false, error: "هذا الرمز مستعمل لموظف آخر" };
    pinFields = { salt, pin: await hash(salt, v.pin) };
  }
  if (old) {
    writeLS(K_STAFF, next.map((u) => (u.id === old.id ? { ...u, ...pinFields } : u)));
    notify();
    return { ok: true, id: old.id };
  }
  const u: StaffUser = { id: newId(), name, perms, active: true, created_at: Date.now(), salt: "", pin: "", ...pinFields };
  writeLS(K_STAFF, [...staff, u]);
  notify();
  return { ok: true, id: u.id };
}
async function pinTaken(pin: string, except?: string): Promise<boolean> {
  for (const u of getStaff()) if (u.id !== except && u.pin === (await hash(u.salt, pin))) return true;
  return false;
}
export async function deleteStaff(id: string): Promise<{ ok: boolean; error?: string }> {
  const rest = getStaff().filter((u) => u.id !== id);
  if (rest.length && !rest.some((u) => u.active && u.perms.includes("settings"))) return { ok: false, error: "يجب أن يبقى موظف واحد على الأقل بصلاحية «الإعدادات»" };
  writeLS(K_STAFF, rest);
  notify();
  return { ok: true };
}

// ── The session on this device ──────────────────────────────────────────────
interface Session { user_id: string; at: number }
const readSession = (): Session | null => { try { const s = JSON.parse(kvGet(K_SESSION) || "null"); return s && typeof s.user_id === "string" ? s : null; } catch { return null; } };
/** Sign-in is required on this device (switched on and at least one employee). */
export const lockOn = () => getPrefs().staffLock && getStaff().some((u) => u.active);
/** Who is signed in (null: nobody, or sign-in is off). */
export function currentUser(): StaffUser | null {
  if (!lockOn()) return null;
  const s = readSession();
  const u = s ? getStaff().find((x) => x.id === s.user_id && x.active) : undefined;
  if (!u || !s) return null;
  const idle = getPrefs().lockMinutes;
  if (idle > 0 && Date.now() - s.at > idle * 60_000) return null;
  return u;
}
/** Still active: pushes the idle lock back. */
export function touchSession() {
  const s = readSession();
  if (s && Date.now() - s.at > 30_000) kvSet(K_SESSION, JSON.stringify({ ...s, at: Date.now() }));
}
export async function signIn(pin: string): Promise<StaffUser | null> {
  for (const u of getStaff()) {
    if (u.active && u.pin === (await hash(u.salt, pin))) {
      kvSet(K_SESSION, JSON.stringify({ user_id: u.id, at: Date.now() } satisfies Session));
      writeAudit(u, "تسجيل دخول", "");
      // Saved before the station opens: a page opened right after must find the session.
      await kvFlush();
      notify();
      return u;
    }
  }
  return null;
}
export function signOut() {
  const u = currentUser();
  if (u) writeAudit(u, "تسجيل خروج", "");
  kvSet(K_SESSION, "null");
  notify();
}
/** May the signed-in employee do this? (always yes while sign-in is off). */
export function can(p: Perm): boolean {
  if (!lockOn()) return true;
  const u = currentUser();
  return !!u && u.perms.includes(p);
}

/** The permission a station page needs (undefined: any signed-in employee). */
export function permForPath(path: string): Perm | undefined {
  const rules: [RegExp, Perm][] = [
    [/^\/station\/(settings|audit)/, "settings"],
    [/^\/station\/(trash)/, "invoices"],
    [/^\/station\/(debts|statement|receipts?|returns)/, "money"],
    [/^\/station\/(items|pricing|devices)/, "prices"],
    [/^\/(station|store)\/(inventory|stocktake|reorder|receive|lots)/, "stock"],
    [/^\/(station|guide)\/service/, "service"],
    [/^\/(station\/(today|forecast)|accounts\/forecast)/, "reports"],
    [/^\/station(\/(sales|quotes|quote|invoice|labs|rep|page)|$|\?)/, "sell"],
  ];
  return rules.find(([re]) => re.test(path))?.[1];
}

// ── Activity log ─────────────────────────────────────────────────────────────
function writeAudit(u: Pick<StaffUser, "id" | "name">, action: string, detail: string) {
  const list = getAudit();
  const e: AuditEntry = { id: newId(), at: Date.now(), user: u.name, user_id: u.id, action, detail: detail.slice(0, 300) };
  writeLS(K_AUDIT, [...list.slice(Math.max(0, list.length - AUDIT_MAX + 1)), e]);
}
/** Write an action to the log as the signed-in employee (nothing while sign-in is off). */
export function logAction(action: string, detail = "") {
  const u = currentUser();
  if (u) writeAudit(u, action, detail);
}

type Rec = Record<string, unknown> & { id: string };
const list = (v: string | null): Rec[] => { try { const x = JSON.parse(v || "[]"); return Array.isArray(x) ? x.filter((r) => r && typeof r.id === "string") : []; } catch { return []; } };
const str = (r: Rec, k: string) => String(r[k] ?? "");

/** What a local save changed, as log lines. */
export function describeChange(k: string, prev: string | null, next: string | null): [string, string][] {
  const out: [string, string][] = [];
  const diff = () => {
    const a = new Map(list(prev).map((r) => [r.id, r])), b = new Map(list(next).map((r) => [r.id, r]));
    return {
      added: [...b.values()].filter((r) => !a.has(r.id)),
      removed: [...a.values()].filter((r) => !b.has(r.id)),
      changed: [...b.values()].filter((r) => a.has(r.id) && JSON.stringify(a.get(r.id)) !== JSON.stringify(r)).map((r) => [a.get(r.id)!, r] as const),
    };
  };
  const ref = (r: Rec) => str(r, "sale_ref") || str(r, "sale_no");
  switch (k) {
    case "station.sales.v1": {
      const d = diff();
      const inTrash = new Set(list(kvGet("station.trash.v1")).map((r) => r.id));
      d.added.filter((r) => inTrash.has(r.id)).forEach((r) => out.push(["استرجاع فاتورة من السلة", `${ref(r)} — ${str(r, "lab_name")}`]));
      d.added.filter((r) => !inTrash.has(r.id)).forEach((r) => out.push(["فاتورة جديدة", `${ref(r)} — ${str(r, "lab_name")} — ${money(Number(r.net_total) || 0)}`]));
      d.changed.forEach(([o, r]) => out.push(o.status !== r.status && r.status === "cancelled" ? ["إلغاء فاتورة", ref(r)] : ["تعديل فاتورة", `${ref(r)} — ${money(Number(o.net_total) || 0)} ← ${money(Number(r.net_total) || 0)}`]));
      d.removed.forEach((r) => out.push(["حذف فاتورة إلى السلة", `${ref(r)} — ${str(r, "lab_name")}`]));
      break;
    }
    case "station.trash.v1": {
      const d = diff();
      const inSales = new Set(list(kvGet("station.sales.v1")).map((r) => r.id));
      d.removed.filter((r) => !inSales.has(r.id)).forEach((r) => out.push(["حذف فاتورة نهائياً", `${ref(r)} — ${str(r, "lab_name")}`]));
      break;
    }
    case "station.payments.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["سند قبض", `${str(r, "receipt_ref")} — ${str(r, "lab_name")} — ${money(Number(r.amount) || 0)}`]));
      d.removed.forEach((r) => out.push(["حذف سند قبض", `${str(r, "receipt_ref")} — ${money(Number(r.amount) || 0)}`]));
      break;
    }
    case "station.returns.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["مرتجع", `${str(r, "return_ref")} عن ${str(r, "sale_ref")} — ${money(Number(r.total) || 0)}`]));
      d.removed.forEach((r) => out.push(["حذف مرتجع", str(r, "return_ref")]));
      break;
    }
    case "station.quotes.v1": {
      const d = diff();
      d.added.forEach((r) => out.push([r.origin === "rep" ? "طلب مندوب" : "عرض سعر", `${str(r, "quote_ref")} — ${str(r, "lab_name")}`]));
      d.removed.forEach((r) => out.push(["حذف عرض سعر", str(r, "quote_ref")]));
      break;
    }
    case "station.items.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["مادة جديدة", `${str(r, "name")} — ${money(Number(r.price) || 0)}`]));
      d.removed.forEach((r) => out.push(["حذف مادة", str(r, "name")]));
      for (const [o, r] of d.changed) {
        const parts = (["price", "discount_pct", "cost"] as const).filter((f) => o[f] !== r[f]).map((f) => `${{ price: "السعر", discount_pct: "الخصم", cost: "الكلفة" }[f]} ${o[f] ?? 0} ← ${r[f] ?? 0}`);
        if (parts.length) out.push(["تغيير سعر", `${str(r, "name")}: ${parts.join("، ")}`]);
      }
      break;
    }
    case "station.labPrices.v1": case "station.promos.v1":
      out.push([k === "station.promos.v1" ? "تغيير العروض" : "تغيير الأسعار الخاصة", ""]);
      break;
    case "station.moves.v1":
      diff().added.filter((r) => r.kind === "adjust" && !r.countId).forEach((r) => out.push(["تعديل مخزن", `${Number(r.qty) > 0 ? "+" : ""}${r.qty} ${str(r, "note")}`]));
      diff().added.filter((r) => r.kind === "in" && !r.purchaseId).forEach((r) => out.push(["استلام مخزن", `+${r.qty}`]));
      break;
    case "station.counts.v1":
      diff().added.forEach((r) => out.push(["جرد", `${str(r, "date")} — ${(r.lines as unknown[] | undefined)?.length ?? 0} مادة`]));
      break;
    case "station.labs.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["مختبر جديد", str(r, "name")]));
      d.removed.forEach((r) => out.push(["حذف مختبر", str(r, "name")]));
      break;
    }
    case "station.units.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["تسجيل جهاز مختبر", `${str(r, "model")} — ${str(r, "lab_name")}`]));
      d.removed.forEach((r) => out.push(["حذف جهاز مختبر", `${str(r, "model")} — ${str(r, "lab_name")}`]));
      break;
    }
    case "station.visits.v1":
      diff().added.filter((r) => r.kind !== "install" && !r.ticket_id).forEach((r) => out.push(["زيارة صيانة", `${str(r, "date")} ${str(r, "note")}`]));
      break;
    case "station.tickets.v1": {
      const d = diff();
      d.added.forEach((r) => out.push(["بلاغ عطل", `${str(r, "ticket_ref")} — ${str(r, "lab_name")}: ${str(r, "problem")}`]));
      d.changed.filter(([o, r]) => o.status !== r.status).forEach(([, r]) => out.push([r.status === "done" ? "إغلاق بلاغ" : "إعادة فتح بلاغ", `${str(r, "ticket_ref")} ${str(r, "fix")}`]));
      break;
    }
    case "station.prefs.v1": out.push(["تغيير إعدادات المحطة", ""]); break;
    case "station.settings.v1": out.push(["تغيير بيانات الشركة والطباعة", ""]); break;
    case K_STAFF: out.push(["تعديل الموظفين", ""]); break;
  }
  return out;
}

let started = false;
/** Log each local change while an employee is signed in (once per page). */
export function startAudit() {
  if (started || typeof window === "undefined") return;
  started = true;
  onKvChange((k, prev, next, origin) => {
    if (origin !== "local" || k === K_AUDIT || k === K_SESSION) return;
    const u = currentUser();
    if (!u) return;
    for (const [a, d] of describeChange(k, prev, next)) writeAudit(u, a, d);
  });
}
