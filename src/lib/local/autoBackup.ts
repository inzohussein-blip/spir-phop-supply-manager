"use client";

/**
 * Automatic backup («النسخ الاحتياطي التلقائي»), set per device in «محطة المزامنة» ← «النسخ الاحتياطي»
 * (by default: a file that downloads by itself every 3 months, counted from the first open):
 *  - "folder": a full backup file written into a folder chosen on this computer (Chrome / Edge),
 *    keeping the last N files;
 *  - "download": the file downloads by itself (into the browser's downloads folder);
 *  - "db": kept in the company's database (with the company sync), the last N of this device.
 * It runs while any station is open: on opening, then every half hour it checks whether the
 * interval has passed.
 */

import { readLS, writeLS } from "@/lib/local/util";
import { exportAll, backupFileName } from "./fullBackup";

export type AutoMode = "off" | "folder" | "download" | "db";
export interface AutoBackup {
  mode: AutoMode; everyHours: number; keep: number; lastAt: number; lastError: string; folderName: string; images: boolean;
  /** When the schedule started on this device (first open): the first file is due one interval later. */
  since: number;
  /** The last full backup of any kind (automatic, or «تنزيل نسخة كاملة» by hand). */
  fullAt: number;
}
const KEY = "station.autoBackup.v1"; // this device only (kv DEVICE_ONLY)
/** Every 3 months by default. */
export const DEFAULT_EVERY_HOURS = 24 * 90;
export const AUTO_DEFAULT: AutoBackup = { mode: "download", everyHours: DEFAULT_EVERY_HOURS, keep: 10, lastAt: 0, lastError: "", folderName: "", images: true, since: 0, fullAt: 0 };
/** The intervals offered (hours). */
export const AUTO_EVERY: [number, string][] = [[24, "يومياً"], [24 * 7, "أسبوعياً"], [24 * 14, "كل أسبوعين"], [24 * 30, "شهرياً"], [DEFAULT_EVERY_HOURS, "كل 3 أشهر (الافتراضي)"], [24 * 182, "كل 6 أشهر"]];
export const AUTO_EVENT = "lab-auto-backup";

export function getAuto(): AutoBackup {
  const a = { ...AUTO_DEFAULT, ...readLS<Partial<AutoBackup>>(KEY, {}) };
  return {
    mode: (["off", "folder", "download", "db"] as const).includes(a.mode) ? a.mode : "off",
    everyHours: Math.min(24 * 183, Math.max(1, Math.round(Number(a.everyHours) || DEFAULT_EVERY_HOURS))),
    keep: Math.min(100, Math.max(1, Math.round(Number(a.keep) || 10))),
    lastAt: Number(a.lastAt) || 0, lastError: String(a.lastError ?? ""), folderName: String(a.folderName ?? ""), images: a.images !== false,
    since: Number(a.since) || 0, fullAt: Math.max(Number(a.fullAt) || 0, Number(a.lastAt) || 0),
  };
}
export function saveAuto(patch: Partial<AutoBackup>) {
  writeLS(KEY, { ...getAuto(), ...patch });
  try { window.dispatchEvent(new Event(AUTO_EVENT)); } catch { /* ignore */ }
}

// ── The chosen folder (its handle kept in IndexedDB "lab-backup") ────────────
type DirHandle = { name: string; queryPermission(o: { mode: string }): Promise<string>; requestPermission(o: { mode: string }): Promise<string>;
  getFileHandle(n: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob | string): Promise<void>; close(): Promise<void> }> }>;
  removeEntry(n: string): Promise<void>; values(): AsyncIterable<{ kind: string; name: string }> };
const idb = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open("lab-backup", 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("h")) r.result.createObjectStore("h"); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function handleGet(): Promise<DirHandle | null> {
  try {
    const d = await idb();
    return await new Promise((res) => { const r = d.transaction("h").objectStore("h").get("dir"); r.onsuccess = () => res((r.result as DirHandle) ?? null); r.onerror = () => res(null); });
  } catch { return null; }
}
async function handleSet(h: DirHandle | null) {
  const d = await idb();
  await new Promise<void>((res) => { const t = d.transaction("h", "readwrite"); if (h) t.objectStore("h").put(h, "dir"); else t.objectStore("h").delete("dir"); t.oncomplete = () => res(); t.onerror = () => res(); });
}
export const folderSupported = () => typeof window !== "undefined" && "showDirectoryPicker" in window;
/** Choose the folder (needs a click). */
export async function chooseFolder(): Promise<boolean> {
  try {
    const h = await (window as unknown as { showDirectoryPicker(o: { mode: string }): Promise<DirHandle> }).showDirectoryPicker({ mode: "readwrite" });
    await handleSet(h);
    saveAuto({ folderName: h.name, lastError: "" });
    return true;
  } catch { return false; }
}
/** After the browser restarts, writing to the folder needs a click to allow it again. */
export async function folderNeedsPermission(): Promise<boolean> {
  const h = await handleGet();
  if (!h) return false;
  try { return (await h.queryPermission({ mode: "readwrite" })) !== "granted"; } catch { return true; }
}
export async function allowFolder(): Promise<boolean> {
  const h = await handleGet();
  if (!h) return false;
  try { return (await h.requestPermission({ mode: "readwrite" })) === "granted"; } catch { return false; }
}

async function writeFolder(json: string, name: string, keep: number) {
  const h = await handleGet();
  if (!h) throw new Error("اختر مجلد النسخ أولاً");
  if ((await h.queryPermission({ mode: "readwrite" })) !== "granted") throw new Error("needs_permission");
  const f = await h.getFileHandle(name, { create: true });
  const w = await f.createWritable();
  await w.write(new Blob([json], { type: "application/json" }));
  await w.close();
  const files: string[] = [];
  for await (const e of h.values()) if (e.kind === "file" && /^spir-backup-.*\.json$/.test(e.name)) files.push(e.name);
  for (const old of files.sort().reverse().slice(keep)) { try { await h.removeEntry(old); } catch { /* ignore */ } }
}
function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Make a backup now in the chosen way. Returns an error message, or "" when done. */
export async function runBackup(): Promise<string> {
  const a = getAuto();
  if (a.mode === "off") return "";
  try {
    // In the company's database without the pictures (they travel with «مزامنة الصور»), to stay small.
    const b = await exportAll(a.mode !== "db" && a.images);
    const json = JSON.stringify(b);
    const name = backupFileName(b.at);
    if (a.mode === "folder") await writeFolder(json, name, a.keep);
    else if (a.mode === "download") download(json, name);
    else {
      if (process.env.NEXT_PUBLIC_STATION_SYNC !== "1") throw new Error("هذه النسخة من المنظومة بلا مزامنة");
      const sync = await import("@/lib/sync/client");
      if (!(await sync.dbBackupReady())) throw new Error("اربط الجهاز بقاعدة بيانات الشركة أولاً");
      if (json.length > 3_500_000) throw new Error("النسخة أكبر من أن تُحفظ في القاعدة — استعمل «مجلد على الحاسوب»");
      await sync.uploadDbBackup(json, name, a.keep);
    }
    saveAuto({ lastAt: Date.now(), fullAt: Date.now(), lastError: "" });
    return "";
  } catch (e) {
    const msg = e instanceof Error ? (e.message === "needs_permission" ? "اسمح بالكتابة في المجلد (زر «السماح») — يطلبه المتصفح بعد إعادة تشغيله" : e.message) : "تعذّر النسخ";
    saveAuto({ lastError: msg });
    return msg;
  }
}
/** Due now? (the interval has passed since the last backup). */
/** When the next automatic backup is due (null: off). */
export const nextBackupAt = (a = getAuto()) => (a.mode === "off" ? null : Math.max(a.lastAt, a.since) + a.everyHours * 3_600_000);
/** A full backup was taken by hand («تنزيل نسخة كاملة»): counts for the reminders. */
export const noteFullBackup = () => saveAuto({ fullAt: Date.now() });
export const backupDue = (a = getAuto(), at = Date.now()) => a.mode !== "off" && at - Math.max(a.lastAt, a.since) >= a.everyHours * 3_600_000;

let started = false;
/** Start the schedule (once per page). */
export function startAutoBackup() {
  if (started || typeof window === "undefined") return;
  started = true;
  // First open on this device: the default schedule counts from now (the first file after 3 months).
  if (!getAuto().since) saveAuto({ since: Date.now() });
  const tick = () => { if (backupDue()) void runBackup(); };
  setTimeout(tick, 15_000); // let the station settle first
  setInterval(tick, 30 * 60_000);
}
