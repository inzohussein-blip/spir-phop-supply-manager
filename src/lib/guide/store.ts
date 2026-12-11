"use client";

/**
 * Local store of the «دليل الأجهزة والمواد» station — a knowledge base of the devices the company
 * supplies: what each device is, its materials, how to use it, the tests it supports, its
 * maintenance, tips and troubleshooting, with pictures. Text lives in the browser store
 * (lib/local/kv) under "guide.*"; images live in IndexedDB (see ./media).
 *
 * The materials of a device also come live from the sales station on this device (its items
 * linked to a device of the same name), with their price and stock.
 */

import { kvGet, kvSet, kvBytes } from "@/lib/local/kv";
import { exportImages, importImages, exportImagesByIds, importImageIfMissing, type MediaExport } from "./media";

export interface TStep { id: string; text: string; imageId?: string; warn?: boolean }
export interface TGalleryItem { id: string; imageId: string; caption: string }
export interface TLink { id: string; note?: string }
/** A material the device uses (reagent, solution, consumable…), beyond the sales station's items. */
export interface GMaterial { id: string; name: string; role?: string; note?: string }
/** A test the device runs. */
export interface GTest { id: string; name: string; code?: string; sample?: string; note?: string }
/** Troubleshooting row: problem → likely cause → fix. */
export interface TTrouble { id: string; problem: string; cause: string; fix: string }
export interface TRevision { version: number; at: number; note?: string }

export interface GuideDevice {
  id: string;
  name: string;
  name_en?: string;
  abbr?: string;
  /** Device type (Hematology, Chemistry, Immunology…) — the library filters on it. */
  kind?: string;
  manufacturer?: string;
  coverImageId?: string;
  /** What the device is for. */
  purpose?: string;
  /** Principle of operation. */
  summary?: string;
  /** Technical specifications (throughput, sample volume, parameters…). */
  specs?: string;
  materials: GMaterial[];
  /** How to use it, step by step. */
  steps: TStep[];
  tests: GTest[];
  /** Daily / weekly / monthly maintenance. */
  maintenance?: string;
  /** "Golden notes" — practical experience, common errors, tricks. */
  tips: string[];
  safety?: string;
  gallery: TGalleryItem[];
  links: TLink[];
  troubles?: TTrouble[];
  /** Document control: version bumps automatically when content changes. */
  version?: number;
  reviewedBy?: string;
  reviewedAt?: string; // YYYY-MM-DD
  nextReview?: string; // YYYY-MM-DD
  history?: TRevision[];
  updated_at: number;
}

export interface GuideSettings {
  title: string;
  subtitle: string;
  footer?: string;
  logoImageId?: string;
  /** Printed in the safety box when a device has none of its own. */
  defaultSafety: string;
  preparedBy?: string;
  /** Default months until a guide's next review. */
  reviewMonths?: number;
}

const K_DEVICES = "guide.devices.v1";
const K_SETTINGS = "guide.settings.v1";
const K_SEEDED = "guide.seeded.v1";
const K_FAVS = "guide.favs.v1";
const K_RECENT = "guide.recent.v1";

export const today = () => new Date().toLocaleDateString("en-CA");
/** YYYY-MM-DD `months` from now. */
export function addMonths(months: number, from = new Date()): string {
  const d = new Date(from);
  d.setMonth(d.getMonth() + months);
  return d.toLocaleDateString("en-CA");
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = kvGet(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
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

/** First run: a few example devices to start from. */
function ensureSeed(): void {
  if (read<boolean>(K_SEEDED, false)) return;
  const next = addMonths(12);
  write(K_DEVICES, seedData().map((t) => ({ ...t, version: 1, history: [{ version: 1, at: Date.now(), note: "إصدار أول" }], nextReview: next })));
  write(K_SEEDED, true);
}

/** Old or partial records made complete (lists always present). */
const complete = (d: Partial<GuideDevice> & { id: string; name: string }): GuideDevice => ({
  materials: [], steps: [], tests: [], tips: [], gallery: [], links: [], updated_at: Date.now(), ...d,
} as GuideDevice);

// ── Devices ──────────────────────────────────────────────────────────────────
export function getDevices(): GuideDevice[] { ensureSeed(); return read<GuideDevice[]>(K_DEVICES, []).map(complete); }
export function getDevice(id: string): GuideDevice | null { return getDevices().find((t) => t.id === id) ?? null; }
/** Content fingerprint — ignores bookkeeping fields, so only real edits bump the version. */
function contentKey(t: GuideDevice): string {
  const { updated_at: _u, version: _v, history: _h, ...rest } = t;
  void _u; void _v; void _h;
  return JSON.stringify(rest);
}
/** Save a device. A new one starts at v1; a changed one gets version + 1 and a history entry. */
export function saveDevice(t: GuideDevice, changeNote?: string): GuideDevice {
  const all = getDevices();
  const prev = all.find((x) => x.id === t.id);
  const now = Date.now();
  let rec: GuideDevice;
  if (!prev) {
    rec = {
      ...t, version: 1, updated_at: now,
      history: [{ version: 1, at: now, note: changeNote?.trim() || "إصدار أول" }],
      nextReview: t.nextReview || addMonths(getSettings().reviewMonths ?? 12),
    };
  } else if (contentKey(prev) !== contentKey(t)) {
    const v = (prev.version ?? 1) + 1;
    rec = { ...t, version: v, updated_at: now, history: [...(prev.history ?? []), { version: v, at: now, ...(changeNote?.trim() ? { note: changeNote.trim() } : {}) }] };
  } else {
    rec = prev;
  }
  write(K_DEVICES, prev ? all.map((x) => (x.id === t.id ? rec : x)) : [...all, rec]);
  return rec;
}
/** Full-text match inside a device's content (not its name): the first matching field with a snippet. */
export function contentMatch(t: GuideDevice, term: string): { field: string; before: string; hit: string; after: string } | null {
  const q = term.trim().toLowerCase();
  if (!q) return null;
  const fields: [string, string | undefined][] = [
    ["الاستخدام", t.purpose], ["مبدأ العمل", t.summary], ["المواصفات", t.specs], ["الشركة المصنّعة", t.manufacturer],
    ...t.materials.map((m) => ["مادة", `${m.name} ${m.role ?? ""} ${m.note ?? ""}`] as [string, string]),
    ...t.steps.map((s, i) => [`الخطوة ${i + 1}`, s.text] as [string, string]),
    ...t.tests.map((x) => ["فحص", `${x.name} ${x.code ?? ""} ${x.sample ?? ""} ${x.note ?? ""}`] as [string, string]),
    ["الصيانة", t.maintenance],
    ...t.tips.map((x) => ["ملاحظة", x] as [string, string]),
    ...(t.troubles ?? []).map((r) => ["حل المشاكل", `${r.problem} — ${r.cause} — ${r.fix}`] as [string, string]),
    ["السلامة", t.safety],
    ...t.gallery.map((g) => ["صورة", g.caption] as [string, string]),
  ];
  for (const [field, raw] of fields) {
    const text = (raw ?? "").replace(/\*\*|==/g, "");
    const i = text.toLowerCase().indexOf(q);
    if (i === -1) continue;
    const start = Math.max(0, i - 40), end = Math.min(text.length, i + q.length + 60);
    return {
      field,
      before: (start > 0 ? "…" : "") + text.slice(start, i),
      hit: text.slice(i, i + q.length),
      after: text.slice(i + q.length, end) + (end < text.length ? "…" : ""),
    };
  }
  return null;
}

/** Review status from the next-review date: overdue, due within 30 days, or fine. */
export function reviewStatus(t: GuideDevice): "overdue" | "soon" | "ok" | null {
  if (!t.nextReview) return null;
  const now = new Date();
  const days = Math.round((new Date(t.nextReview + "T00:00:00").getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
  return days < 0 ? "overdue" : days <= 30 ? "soon" : "ok";
}
/** Create empty device cards from pasted lines: "الاسم | English | الرمز | النوع". Skips existing names. */
export function bulkCreate(text: string): number {
  const all = getDevices();
  const names = new Set(all.map((t) => t.name.trim().toLowerCase()));
  const months = getSettings().reviewMonths ?? 12;
  const now = Date.now();
  const created: GuideDevice[] = [];
  for (const line of text.split("\n")) {
    const [ar, en, abbr, kind] = line.split(/[|،,\t]/).map((x) => x?.trim() ?? "");
    if (!ar || names.has(ar.toLowerCase())) continue;
    names.add(ar.toLowerCase());
    created.push({
      ...blankDevice(), name: ar, name_en: en || undefined, abbr: abbr || undefined, kind: kind || undefined,
      version: 1, history: [{ version: 1, at: now, note: "إنشاء سريع" }], nextReview: addMonths(months),
    });
  }
  if (created.length) write(K_DEVICES, [...all, ...created]);
  return created.length;
}
/** Delete a device and remove every link that points to it. */
export function deleteDevice(id: string): void {
  write(K_DEVICES, getDevices().filter((t) => t.id !== id).map((t) => ({ ...t, links: t.links.filter((l) => l.id !== id) })));
  write(K_FAVS, getFavs().filter((x) => x !== id));
  write(K_RECENT, getRecent().filter((x) => x !== id));
}
export function blankDevice(): GuideDevice {
  return { id: uid(), name: "", materials: [], steps: [], tests: [], tips: [], gallery: [], links: [], updated_at: Date.now() };
}
/** Devices that link TO this one. */
export function backlinks(id: string): { device: GuideDevice; note?: string }[] {
  const out: { device: GuideDevice; note?: string }[] = [];
  for (const t of getDevices()) {
    const l = t.links.find((x) => x.id === id);
    if (l && t.id !== id) out.push({ device: t, note: l.note });
  }
  return out;
}

// ── Favourites & recently viewed ─────────────────────────────────────────────
export function getFavs(): string[] { return read<string[]>(K_FAVS, []); }
export function toggleFav(id: string): boolean {
  const f = getFavs();
  const on = !f.includes(id);
  write(K_FAVS, on ? [id, ...f] : f.filter((x) => x !== id));
  return on;
}
export function getRecent(): string[] { return read<string[]>(K_RECENT, []); }
export function pushRecent(id: string): void { write(K_RECENT, [id, ...getRecent().filter((x) => x !== id)].slice(0, 8)); }

// ── The sales station's items for a device (same device name on this device) ──
export interface StationMaterial { id: string; name: string; price: number; discount_pct: number; quantity: number; unit: string; notes?: string }
export function stationMaterials(deviceName: string): StationMaterial[] {
  const n = deviceName.trim().toLowerCase();
  if (!n) return [];
  const devices = read<{ id: string; name: string }[]>("station.devices.v1", []);
  const ids = new Set(devices.filter((d) => d.name.trim().toLowerCase() === n).map((d) => d.id));
  if (!ids.size) return [];
  return read<(StationMaterial & { deviceId?: string; is_active?: boolean })[]>("station.items.v1", [])
    .filter((i) => i.deviceId && ids.has(i.deviceId) && i.is_active !== false)
    .map(({ id, name, price, discount_pct, quantity, unit, notes }) => ({ id, name, price, discount_pct, quantity, unit, notes }));
}
/** Sales station device names not in the guide yet (to add them quickly). */
export function stationDevicesMissing(): { name: string; kind?: string }[] {
  const have = new Set(getDevices().map((d) => d.name.trim().toLowerCase()));
  return read<{ name: string; kind?: string }[]>("station.devices.v1", []).filter((d) => d.name && !have.has(d.name.trim().toLowerCase()));
}

/** Where an image is used (devices, logo) — shown before deleting. */
export function imageUsage(imageId: string): string[] {
  const out: string[] = [];
  for (const t of getDevices()) {
    if (t.coverImageId === imageId || t.steps.some((s) => s.imageId === imageId) || t.gallery.some((g) => g.imageId === imageId)) out.push(t.name);
  }
  if (getSettings().logoImageId === imageId) out.push("شعار الطباعة");
  return out;
}
/** Drop every reference to a deleted image. */
export function removeImageRefs(imageId: string): void {
  write(K_DEVICES, getDevices().map((t) => ({
    ...t,
    coverImageId: t.coverImageId === imageId ? undefined : t.coverImageId,
    steps: t.steps.map((s) => (s.imageId === imageId ? { ...s, imageId: undefined } : s)),
    gallery: t.gallery.filter((g) => g.imageId !== imageId),
  })));
  const st = getSettings();
  if (st.logoImageId === imageId) write(K_SETTINGS, { ...st, logoImageId: undefined });
}

// ── Settings ─────────────────────────────────────────────────────────────────
export function getSettings(): GuideSettings {
  return read<GuideSettings>(K_SETTINGS, {
    title: "شركة سبير للتجهيزات المختبرية",
    subtitle: "دليل الأجهزة والمواد",
    footer: "",
    defaultSafety:
      "ارتدِ القفازات والصدرية ونظارات الوقاية.\nتعامل مع كل عينة على أنها معدية محتملة.\nلا تفتح غطاء الجهاز أثناء التشغيل.\nشغّل عينة السيطرة (QC) قبل عينات المرضى ودوّن نتيجتها.\nتخلّص من المخلفات حسب تعليمات الشركة المصنّعة.",
  });
}
export function saveSettings(s: GuideSettings): void { write(K_SETTINGS, s); }

/** Text storage (bytes, approx.). */
export function textUsage(): number { return kvBytes("guide."); }

// ── Backup (text + images in one file) ───────────────────────────────────────
export interface GuideBackup {
  app: "spir-guide";
  version: 1;
  exported_at: string;
  devices: GuideDevice[];
  settings: GuideSettings;
  favs?: string[];
  images: MediaExport[];
}
export async function exportBackup(): Promise<GuideBackup> {
  return {
    app: "spir-guide", version: 1, exported_at: new Date().toISOString(),
    devices: getDevices(), settings: getSettings(), favs: getFavs(),
    images: await exportImages(),
  };
}
export async function importBackup(data: unknown): Promise<boolean> {
  const b = data as Partial<GuideBackup>;
  if (!b || b.app !== "spir-guide" || !Array.isArray(b.devices)) return false;
  write(K_DEVICES, b.devices);
  if (b.settings) write(K_SETTINGS, b.settings);
  if (b.favs) write(K_FAVS, b.favs);
  write(K_SEEDED, true);
  if (Array.isArray(b.images)) await importImages(b.images);
  return true;
}

// ── Share a single device guide (with its images) ────────────────────────────
export interface DevicePackage {
  app: "spir-guide-device";
  version: 1;
  exported_at: string;
  device: GuideDevice;
  /** Linked devices by name, so links can be re-attached on another device. */
  linkNames: { id: string; name: string }[];
  images: MediaExport[];
}
export async function exportDevicePackage(id: string): Promise<DevicePackage | null> {
  const t = getDevice(id);
  if (!t) return null;
  const imageIds = [t.coverImageId, ...t.steps.map((s) => s.imageId), ...t.gallery.map((g) => g.imageId)].filter(Boolean) as string[];
  const all = getDevices();
  return {
    app: "spir-guide-device", version: 1, exported_at: new Date().toISOString(),
    device: t,
    linkNames: t.links.map((l) => ({ id: l.id, name: all.find((x) => x.id === l.id)?.name ?? "" })),
    images: await exportImagesByIds(imageIds),
  };
}
/** Find a local device matching a shared one (same id, else same name). */
export function findExisting(pkg: DevicePackage): GuideDevice | null {
  const all = getDevices();
  const n = pkg.device.name.trim().toLowerCase();
  return all.find((x) => x.id === pkg.device.id) ?? all.find((x) => x.name.trim().toLowerCase() === n) ?? null;
}
export function isDevicePackage(d: unknown): d is DevicePackage {
  const p = d as Partial<DevicePackage>;
  return !!p && p.app === "spir-guide-device" && !!p.device && typeof p.device.name === "string";
}
/** Import a shared device. "replace" overwrites the matching local one; "copy" adds it alongside. */
export async function importDevicePackage(pkg: DevicePackage, mode: "replace" | "copy" | "new"): Promise<{ id: string; droppedLinks: number }> {
  const norm = (s: string) => s.trim().toLowerCase();
  for (const img of pkg.images) await importImageIfMissing(img);
  const all = getDevices();
  let dropped = 0;
  const links: TLink[] = [];
  for (const l of pkg.device.links) {
    const name = pkg.linkNames.find((x) => x.id === l.id)?.name ?? "";
    const hit = all.find((x) => x.id === l.id) ?? (name ? all.find((x) => norm(x.name) === norm(name)) : undefined);
    if (hit) links.push({ ...l, id: hit.id }); else dropped++;
  }
  const existing = findExisting(pkg);
  const base: GuideDevice = { ...complete(pkg.device), links };
  let rec: GuideDevice;
  if (mode === "replace" && existing) {
    rec = saveDevice({ ...base, id: existing.id, version: existing.version, history: existing.history }, "استيراد نسخة مشتركة");
  } else {
    const id = mode === "copy" || all.some((x) => x.id === base.id) ? uid() : base.id;
    const name = mode === "copy" ? `${base.name} (نسخة مستوردة)` : base.name;
    const now = Date.now();
    rec = { ...base, id, name, version: 1, history: [{ version: 1, at: now, note: "استيراد" }], updated_at: now };
    write(K_DEVICES, [...getDevices(), rec]);
  }
  return { id: rec.id, droppedLinks: dropped };
}

// ── Starter library ──────────────────────────────────────────────────────────
function seedData(): GuideDevice[] {
  const step = (text: string, warn = false): TStep => ({ id: uid(), text, ...(warn ? { warn } : {}) });
  const mat = (name: string, role: string, note = ""): GMaterial => ({ id: uid(), name, role, ...(note ? { note } : {}) });
  const test = (name: string, code: string, sample: string, note = ""): GTest => ({ id: uid(), name, code, sample, ...(note ? { note } : {}) });
  const now = Date.now();
  const base = { gallery: [] as TGalleryItem[], links: [] as TLink[], updated_at: now };
  return [
    {
      ...base, id: "g-xn350", name: "Sysmex XN-350", name_en: "Automated Hematology Analyzer", abbr: "XN", kind: "Hematology — دم", manufacturer: "Sysmex (اليابان)",
      purpose: "محلل دم آلي لعدّ الكريات الحمر والبيض والصفائح وقياس الهيموغلوبين وحساب المؤشرات (CBC مع تفريق 5 أجزاء).",
      summary: "يعتمد التدفق الخلوي الفلوري (Fluorescence Flow Cytometry) لتفريق الكريات البيض، والمقاومة الكهربائية (Impedance) لعدّ الكريات الحمر والصفائح، وطريقة SLS لقياس الهيموغلوبين.",
      specs: "السرعة: حتى 60 عينة/ساعة.\nحجم العينة: 88 µL دم كامل (EDTA).\nعدد العوامل: 24 عاملاً للتقرير.",
      materials: [mat("CELLPACK DCL", "محلول مخفِّف", "يوضع تحت الجهاز ويُستبدل عند إنذار النفاد"), mat("SULFOLYSER", "محلول تحليل للهيموغلوبين"), mat("Lysercell WDF", "محلول تحليل للتفريق"), mat("Fluorocell WDF", "صبغة فلورية للتفريق", "تُحفظ بعيداً عن الضوء"), mat("XN CHECK", "عينة سيطرة (3 مستويات)", "تُحفظ 2–8°م")],
      steps: [
        step("شغّل الجهاز وانتظر انتهاء الفحص الذاتي والتسخين (Start-up)."),
        step("تأكّد من كفاية المحاليل وصلاحيتها من شاشة Reagent."),
        step("شغّل عينة السيطرة XN CHECK بالمستويات الثلاثة وراجع النتائج قبل عينات المرضى.", true),
        step("اقلب أنبوب EDTA بلطف 8–10 مرات، ثم ضعه في وضع التحليل اليدوي (Manual) واضغط Start."),
        step("راجع الإنذارات (Flags) على الشاشة، وأعد الفحص أو اعمل شريحة دموية عند الحاجة."),
        step("في نهاية اليوم: شغّل Shutdown مع محلول التنظيف CELLCLEAN."),
      ],
      tests: [test("صورة الدم الكاملة", "CBC", "دم كامل EDTA"), test("تفريق الكريات البيض (5 أجزاء)", "WBC DIFF", "دم كامل EDTA"), test("الشبكيات", "RET", "دم كامل EDTA", "حسب الطراز")],
      maintenance: "يومياً: Shutdown مع CELLCLEAN.\nأسبوعياً: تنظيف المقبس (Probe) وفحص خراطيم المحاليل.\nشهرياً أو حسب الإنذار: معايرة (Calibration) من الوكيل.",
      tips: ["العينة المتخثرة تسدّ الجهاز — افحص الأنبوب قبل التحليل.", "لا تستعمل محلولاً مفتوحاً بعد مدة الثبات المكتوبة على العبوة بعد الفتح."],
      troubles: [{ id: uid(), problem: "إنذار انسداد (Clog)", cause: "عينة متخثرة أو ترسبات", fix: "شغّل برنامج التنظيف وأعد الفحص، وافحص العينة" }],
    },
    {
      ...base, id: "g-bs240", name: "Mindray BS-240", name_en: "Chemistry Analyzer", abbr: "BS", kind: "Chemistry — كيمياء", manufacturer: "Mindray (الصين)",
      purpose: "محلل كيمياء سريرية آلي لفحوص الكيمياء الروتينية (السكر، وظائف الكلى والكبد، الدهون…).",
      summary: "قياس ضوئي (Photometry) بأطوال موجية متعددة، بطرق النقطة النهائية والحركية.",
      specs: "السرعة: 200 فحص/ساعة.\nمواقع العينات والكواشف: 40.\nحجم التفاعل: 180–500 µL.",
      materials: [mat("كواشف الكيمياء (Glucose, Urea, Creatinine…)", "كاشف", "حسب قائمة الفحوص"), mat("محلول الغسيل (Wash Solution)", "محلول"), mat("معايرات ومواد سيطرة", "معايرة/سيطرة")],
      steps: [
        step("شغّل الجهاز واتركه يسخّن حتى تستقر حرارة التفاعل 37°م."),
        step("حمّل الكواشف في مواقعها وتحقّق من الكميات في شاشة Reagent."),
        step("اعمل المعايرة عند الحاجة، ثم شغّل عينات السيطرة.", true),
        step("سجّل العينات (Sample Request) واختر الفحوص، ثم ضع الأنابيب في مواقعها واضغط Start."),
        step("راجع النتائج والإنذارات واطبعها أو صدّرها."),
      ],
      tests: [test("سكر الدم", "GLU", "مصل/بلازما"), test("اليوريا", "UREA", "مصل"), test("الكرياتينين", "CREA", "مصل"), test("إنزيمات الكبد", "ALT/AST", "مصل"), test("الدهون", "CHOL/TG", "مصل")],
      maintenance: "يومياً: غسيل المقبس وتفريغ النفايات.\nأسبوعياً: تنظيف الكيوفيتات وفحص المصباح.\nعند الإنذار: استبدال المصباح (Lamp).",
      tips: ["العينات المتحللة والدهنية تشوّش القراءة — دوّن ذلك.", "لا تخلط كواشف من دفعات مختلفة دون معايرة جديدة."],
      troubles: [{ id: uid(), problem: "السيطرة خارج الحدود", cause: "كاشف منتهي أو معايرة قديمة", fix: "تحقّق من الصلاحية وأعد المعايرة ثم السيطرة" }],
    },
    {
      ...base, id: "g-maglumi", name: "Maglumi 800", name_en: "Chemiluminescence Immunoassay Analyzer", abbr: "CLIA", kind: "Immunology — هرمونات", manufacturer: "Snibe (الصين)",
      purpose: "محلل مناعي بالتألق الكيميائي لفحوص الهرمونات والفيتامينات ودلالات الأورام والأمراض المعدية.",
      summary: "مقايسة مناعية بجزيئات مغناطيسية وتألق كيميائي (CLIA)؛ شدة الضوء تتناسب مع تركيز المادة.",
      specs: "السرعة: حتى 180 فحص/ساعة.\nمواقع الكواشف: 9.",
      materials: [mat("كتات الفحوص (TSH, Vitamin D…)", "كاشف", "لكل فحص كت خاص به"), mat("Starter 1+2", "محلول بدء التفاعل"), mat("Wash Concentrate", "محلول غسيل مركّز"), mat("Reaction Modules", "مستهلكات")],
      steps: [
        step("شغّل الجهاز وتحقّق من المحاليل والمستهلكات."),
        step("حمّل الكتات؛ عند فتح كت جديد اعمل معايرة (Calibration).", true),
        step("شغّل مواد السيطرة ثم سجّل العينات واختر الفحوص."),
        step("ضع العينات واضغط Start، وراجع النتائج بعد انتهاء زمن الفحص."),
      ],
      tests: [test("الهرمون المحفّز للدرقية", "TSH", "مصل"), test("فيتامين د", "25-OH Vit D", "مصل"), test("هرمون الحمل", "β-HCG", "مصل"), test("الفيريتين", "FERRITIN", "مصل")],
      maintenance: "يومياً: فحص المحاليل وتفريغ النفايات.\nأسبوعياً: تنظيف المقبس.",
      tips: ["تُحفظ الكتات في الثلاجة 2–8°م وتُترك 30 دقيقة لتصل حرارة الغرفة قبل الاستعمال."],
      troubles: [],
    },
  ];
}
