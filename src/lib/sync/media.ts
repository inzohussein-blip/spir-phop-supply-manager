"use client";

/**
 * Pictures between the company's devices («مزامنة الصور»). The sync sends text only — a data URL
 * inside a record stays on its device — so the pictures travel as their own records in
 * "station.media.v1", one per picture, their content as plain base64 (not a data URL):
 *  - "setting.logo" / "setting.signature" / "setting.stamp" — the station's report settings
 *    (an empty picture means it was removed);
 *  - "guide.<id>" — the device guide's pictures (with caption and size).
 * A device writes its own pictures here when they change (and once, the ones it already has),
 * and puts the pictures arriving from the other devices where they belong.
 */

import { readLS, writeLS } from "@/lib/local/util";
import { companySyncOn } from "./protocol";

export const MEDIA_KEY = "station.media.v1";
const SETTINGS_KEY = "station.settings.v1";
const PREFS_KEY = "station.prefs.v1";
const BACKFILL_FLAG = "local.mediaBackfill.v1";

export interface MediaItem { id: string; kind: "setting" | "guide"; mime: string; b64: string; caption?: string; w?: number; h?: number; created_at?: number; at: number }

/** On while this computer syncs with the company's others (automatic sync in «محطة المزامنة», or a
 *  build with the lab-database sync), unless «مزامنة الصور» is switched off. */
export function mediaSyncOn(): boolean {
  if (process.env.NEXT_PUBLIC_STATION_SYNC !== "1" && !companySyncOn()) return false;
  return readLS<{ mediaSync?: boolean }>(PREFS_KEY, {}).mediaSync !== false;
}
/** «مزامنة الصور» (both «محطة المزامنة ← الإعدادات» and the sales station's settings). */
export function setMediaSync(on: boolean) {
  writeLS(PREFS_KEY, { ...readLS<Record<string, unknown>>(PREFS_KEY, {}), mediaSync: on });
}
const getMedia = () => readLS<MediaItem[]>(MEDIA_KEY, []);
function put(item: MediaItem) {
  const list = getMedia();
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0 && list[i].b64 === item.b64 && list[i].caption === item.caption) return;
  writeLS(MEDIA_KEY, i >= 0 ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]);
}
const split = (dataUrl: string) => { const m = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl); return m ? { mime: m[1], b64: m[2] } : null; };
const join = (m: MediaItem) => (m.b64 ? `data:${m.mime};base64,${m.b64}` : "");

/** A report picture changed on this device (empty: removed). */
export function publishSettingImage(kind: string, dataUrl: string): void {
  if (!mediaSyncOn()) return;
  const p = dataUrl ? split(dataUrl) : { mime: "image/png", b64: "" };
  if (p) put({ id: `setting.${kind}`, kind: "setting", mime: p.mime, b64: p.b64, at: Date.now() });
}
/** A device-guide picture added or re-captioned on this device. */
export function publishGuideImage(item: { id: string; dataUrl: string; caption: string; w: number; h: number; created_at: number }): void {
  if (!mediaSyncOn()) return;
  const p = split(item.dataUrl);
  if (p) put({ id: `guide.${item.id}`, kind: "guide", mime: p.mime, b64: p.b64, caption: item.caption, w: item.w, h: item.h, created_at: item.created_at, at: Date.now() });
}
export function unpublishGuideImage(id: string): void {
  if (!mediaSyncOn()) return;
  const list = getMedia();
  if (list.some((x) => x.id === `guide.${id}`)) writeLS(MEDIA_KEY, list.filter((x) => x.id !== `guide.${id}`));
}

/** Put the pictures from the other devices where they belong. Returns how many changed here. */
export async function applyMedia(): Promise<number> {
  if (!mediaSyncOn()) return 0;
  let n = 0;
  const media = getMedia();
  const settings = readLS<Record<string, unknown>>(SETTINGS_KEY, {});
  let next = settings;
  for (const m of media.filter((x) => x.kind === "setting")) {
    const kind = m.id.slice("setting.".length);
    const url = join(m);
    if ((settings[kind] ?? "") !== url) { next = { ...next, [kind]: url }; n++; }
  }
  if (next !== settings) writeLS(SETTINGS_KEY, next);
  const guide = media.filter((x) => x.kind === "guide" && x.b64);
  if (guide.length) {
    const { importImageIfMissing, getImage, setCaption } = await import("@/lib/guide/media");
    for (const m of guide) {
      const id = m.id.slice("guide.".length);
      const have = await getImage(id);
      if (!have) { await importImageIfMissing({ id, caption: m.caption ?? "", created_at: m.created_at ?? m.at, w: m.w ?? 0, h: m.h ?? 0, dataUrl: join(m) }); n++; }
      else if ((m.caption ?? "") !== have.caption) await setCaption(id, m.caption ?? "");
    }
  }
  return n;
}

/** Once per device: its own pictures go out (they were made before the pictures synced). */
export async function backfillMedia(): Promise<void> {
  if (!mediaSyncOn()) return;
  try { if (localStorage.getItem(BACKFILL_FLAG)) return; } catch { return; }
  const settings = readLS<Record<string, unknown>>(SETTINGS_KEY, {});
  for (const kind of ["logo", "signature", "stamp"]) {
    const v = settings[kind];
    if (typeof v === "string" && v.startsWith("data:") && !getMedia().some((m) => m.id === `setting.${kind}`)) publishSettingImage(kind, v);
  }
  const { exportImages } = await import("@/lib/guide/media");
  for (const img of await exportImages()) if (!getMedia().some((m) => m.id === `guide.${img.id}`)) publishGuideImage(img);
  try { localStorage.setItem(BACKFILL_FLAG, String(Date.now())); } catch { /* ignore */ }
}
