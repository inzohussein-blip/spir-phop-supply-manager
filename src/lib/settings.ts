import "server-only";
import { cache } from "react";
import { query } from "@/lib/db";
import { DEFAULT_SETTINGS, cleanSettings, type AppSettings, type ImageKind } from "@/lib/settings-shared";

/**
 * Company identity and the report customizer (Settings): everything that shapes
 * the printed invoice, the financial report and the authorization letter. Kept
 * as one JSON value plus the images (logo, signature, stamp) under their own keys, in the
 * request's own database (a company's database, or its section of the site's).
 */

// Created on first use as well as by migration 0014, so existing databases pick it up.
let ensured: Promise<unknown> | null = null;
function ensureTable() {
  ensured ??= query(
    `create table if not exists lab_settings (
       key text primary key, value text not null default '', updated_at timestamptz not null default now())`
  ).catch((e) => { ensured = null; throw e; });
  return ensured;
}

const MAX_IMAGE_BYTES = 300_000;
const IMAGE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const isImageDataUrl = (v: string) => IMAGE_RE.test(v) && v.length <= Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 40;

const IMAGE_KEYS: Record<ImageKind, string> = { logo: "img_logo", signature: "img_signature", stamp: "img_stamp" };

/** Once per request (the layout, the page and the document all ask). */
export const getSettings = cache(async (): Promise<AppSettings> => {
  try {
    await ensureTable();
    const rows = await query<{ key: string; value: string }>(
      `select key, value from lab_settings where key = any($1)`,
      [["settings", ...Object.values(IMAGE_KEYS)]]
    );
    const get = (k: string) => rows.find((r) => r.key === k)?.value ?? "";
    let saved: Record<string, unknown> = {};
    try {
      saved = JSON.parse(get("settings") || "{}");
    } catch {
      /* the defaults */
    }
    const img = (k: ImageKind) => {
      const v = get(IMAGE_KEYS[k]).trim();
      return isImageDataUrl(v) ? v : "";
    };
    return { ...cleanSettings(saved), logo: img("logo"), signature: img("signature"), stamp: img("stamp") };
  } catch {
    return DEFAULT_SETTINGS; // printing must never fail over optional settings
  }
});

async function put(key: string, value: string) {
  await ensureTable();
  await query(
    `insert into lab_settings (key, value, updated_at) values ($1, $2, now())
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, value]
  );
}

export async function saveSettings(v: Record<string, unknown>): Promise<AppSettings> {
  const cur = await getSettings();
  const next = cleanSettings(v, cur);
  const store: Record<string, unknown> = { ...next };
  delete store.logo;
  delete store.signature;
  delete store.stamp;
  await put("settings", JSON.stringify(store));
  return next;
}

/** Set an image (a small data URL made in the browser), or remove it with "". */
export async function saveImage(kind: ImageKind, dataUrl: string): Promise<boolean> {
  if (dataUrl && !isImageDataUrl(dataUrl)) return false;
  await put(IMAGE_KEYS[kind], dataUrl);
  return true;
}
