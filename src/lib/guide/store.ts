"use client";

/**
 * Local store of the «دليل الأقسام والمنتجات» station — a knowledge base of the devices the company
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
/** An ingredient / material of the section's products, with who it suits. */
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
  /** Storage, shelf life after opening and warnings. */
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
    ...t.materials.map((m) => ["منتج", `${m.name} ${m.role ?? ""} ${m.note ?? ""}`] as [string, string]),
    ...t.steps.map((s, i) => [`الخطوة ${i + 1}`, s.text] as [string, string]),
    ...t.tests.map((x) => ["مكوّن", `${x.name} ${x.code ?? ""} ${x.sample ?? ""} ${x.note ?? ""}`] as [string, string]),
    ["الحفظ والتحذيرات", t.maintenance],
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
    title: "متجر سبير أونلاين",
    subtitle: "دليل الأقسام والمنتجات",
    footer: "",
    defaultSafety:
      "ارتدِ القفازات والصدرية ونظارات الوقاية.\nتعامل مع كل عينة على أنها معدية محتملة.\nلا تفتح غطاء القسم أثناء التشغيل.\nشغّل عينة السيطرة (QC) قبل عينات المرضى ودوّن نتيجتها.\nتخلّص من المخلفات حسب تعليمات الشركة المصنّعة.",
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
      ...base, id: "g-xn350", name: "العناية بالبشرة", name_en: "Skincare", abbr: "SK", kind: "Skincare — عناية بالبشرة", manufacturer: "كوري / ياباني / أوروبي",
      purpose: "منتجات تنظيف وترطيب وحماية البشرة: غسول، تونر، سيروم، مرطب، واقي شمس.",
      summary: "الروتين الأساسي: تنظيف ← تونر ← سيروم ← مرطب ← واقي شمس صباحاً. يُختار المنتج حسب نوع البشرة ومشكلتها.",
      specs: "المصدر: Olive Young، YesStyle، Stylevana، iHerb، Amazon.\nأشهر العلامات: COSRX، Beauty of Joseon، Anua، La Roche-Posay، CeraVe.",
      materials: [mat("COSRX Snail Essence 100ml", "سيروم مرمّم", "للبشرة الجافة والحساسة"), mat("Beauty of Joseon Sunscreen", "واقي شمس SPF50+", "يُجدَّد كل ساعتين في الشمس"), mat("CeraVe Foaming Cleanser", "غسول", "للبشرة الدهنية والمختلطة")],
      steps: [
        step("اغسل الوجه بالغسول المناسب لنوع البشرة وجففه بلطف."),
        step("وزّع التونر بالكفين أو بقطنة."),
        step("ضع السيروم (قطرتين أو ثلاث) وانتظر دقيقة حتى يمتص."),
        step("ضع المرطب، ثم واقي الشمس صباحاً بكمية كافية (إصبعين للوجه).", true),
        step("جرّب أي منتج جديد على جزء صغير من الجلد قبل استعماله على كامل الوجه.", true),
      ],
      tests: [test("الحلزون", "Snail Mucin", "جافة / حساسة", "ترطيب وترميم"), test("النياسيناميد", "Niacinamide", "دهنية / مختلطة", "المسام والبقع"), test("حمض الهيالورونيك", "Hyaluronic Acid", "كل الأنواع"), test("الريتينول", "Retinol", "عادية / دهنية", "ليلاً فقط، مع واقي الشمس نهاراً")],
      maintenance: "يُحفظ في مكان بارد وجاف بعيداً عن الشمس.\nالصلاحية بعد الفتح مكتوبة على العبوة (رمز الجرة 6M / 12M).\nلا يُستعمل الريتينول مع الأحماض في الليلة نفسها.",
      tips: ["اسأل الزبون عن نوع بشرته قبل الترشيح.", "تأكّد من أصالة المنتج: رقم الدفعة وتاريخ الإنتاج على العبوة."],
      troubles: [{ id: uid(), problem: "حبوب أو تهيّج بعد منتج جديد", cause: "حساسية من مكوّن أو استعمال مكثّف", fix: "أوقف المنتج وارجع للروتين البسيط، ثم جرّبه على جزء صغير" }],
    },
    {
      ...base, id: "g-bs240", name: "المكياج", name_en: "Makeup", abbr: "MU", kind: "Makeup — مكياج", manufacturer: "كوري / أمريكي",
      purpose: "كريم أساس، كونسيلر، تنت شفاه، ماسكارا، بودرة وفرش.",
      summary: "اللون يُختار حسب درجة البشرة وأندرتونها (دافئ / بارد / محايد)؛ وتُرسل للزبون صورة الدرجات قبل الطلب.",
      specs: "المصدر: Amazon، SHEIN، YesStyle، Noon.\nأشهر العلامات: Maybelline، Rom&nd، Clio، NYX.",
      materials: [mat("Fit Me Foundation", "كريم أساس", "درجات 110 إلى 330"), mat("Rom&nd Lip Tint", "تنت شفاه", "ثابت لساعات"), mat("Makeup Brush Set 12pcs", "فرش", "")],
      steps: [
        step("رطّب البشرة وضع البرايمر."),
        step("ضع كريم الأساس بالإسفنجة أو الفرشاة من وسط الوجه للخارج."),
        step("ثبّت بالبودرة، ثم الكونسيلر والخدود والشفاه."),
        step("أزل المكياج كاملاً قبل النوم بمزيل مناسب.", true),
      ],
      tests: [test("درجة البشرة", "Shade", "فاتحة / حنطية / سمراء"), test("الأندرتون", "Undertone", "دافئ / بارد / محايد"), test("نوع الثبات", "Finish", "مطفي / لامع / ساتان")],
      maintenance: "تُغلق العبوات جيداً بعد الاستعمال.\nالماسكارا تُستبدل كل 3 أشهر بعد الفتح.\nتُغسل الفرش أسبوعياً بشامبو خفيف.",
      tips: ["اطلب من الزبون صورة بضوء النهار لاختيار الدرجة.", "انتبه للدرجات المختلفة بين الموقع والعبوة الحقيقية."],
      troubles: [{ id: uid(), problem: "الدرجة أغمق أو أفتح من المتوقع", cause: "إضاءة الصورة أو اختلاف الموقع", fix: "اعرض الاستبدال إن لم تُفتح العبوة، ودوّن الدرجة الصحيحة للزبون" }],
    },
    {
      ...base, id: "g-maglumi", name: "الملابس", name_en: "Clothing", abbr: "CL", kind: "Clothing — ملابس", manufacturer: "SHEIN / Trendyol / Temu",
      purpose: "فساتين، هوديات، بناطيل، ملابس رياضية وإكسسوارات.",
      summary: "المقاس يُحدَّد من جدول المقاسات في الموقع بالسنتيمتر، لا من الرقم فقط؛ لأن المقاسات تختلف بين المواقع.",
      specs: "المصدر: SHEIN، Trendyol، Temu، Namshi.\nمدة الشحن: 10–20 يوماً حسب الموقع.",
      materials: [mat("SHEIN Summer Dress", "فستان", "مقاسات XS–XL"), mat("Oversized Hoodie", "هودي", "قطن")],
      steps: [
        step("اطلب من الزبون قياس الصدر والخصر والطول بالسنتيمتر."),
        step("قارن القياس بجدول مقاسات الموقع واختر المقاس الأقرب."),
        step("اكتب المقاس واللون في خيارات سطر الطلب.", true),
        step("افحص القطعة عند وصولها المخزن قبل تجهيزها للتوصيل."),
      ],
      tests: [test("القطن", "Cotton", "كل المواسم", "مريح وقابل للانكماش"), test("البوليستر", "Polyester", "صيفي / رياضي"), test("الفسكوز", "Viscose", "صيفي", "يُغسل بماء بارد")],
      maintenance: "تُغسل حسب ملصق القطعة.\nالقطع الداكنة تُغسل وحدها في أول غسلة.",
      tips: ["المقاسات الآسيوية أصغر عادةً بمقاس واحد.", "صوّر القطعة عند وصولها لتجنّب الخلاف عند الإرجاع."],
      troubles: [{ id: uid(), problem: "المقاس غير مناسب", cause: "اختيار بالرقم بدل الجدول", fix: "اتفق مع الزبون على الاستبدال أو البيع من المخزن" }],
    },
  ];
}
