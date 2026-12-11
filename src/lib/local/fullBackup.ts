"use client";

/**
 * One file with everything on this device: every station's data (sales, accounts, letters, the
 * device guide, purchasing, staff…) and the device guide's pictures. Made by hand from any
 * station's settings, or on a schedule by the automatic backup (./autoBackup).
 */

import { kvDataEntries, kvIsData, kvSet, kvFlush } from "@/lib/local/kv";
import { todayYmd } from "@/lib/local/util";

export interface FullBackup {
  app: "spir-supply-full";
  version: 1;
  at: number;
  data: Record<string, string>;
  images?: import("@/lib/guide/media").MediaExport[];
}

/** The backup as JSON (the guide's pictures included unless `withImages` is false). */
export async function exportAll(withImages = true): Promise<FullBackup> {
  const data: Record<string, string> = {};
  for (const [k, v] of kvDataEntries()) data[k] = v;
  let images: FullBackup["images"] = [];
  if (withImages) { try { images = await (await import("@/lib/guide/media")).exportImages(); } catch { images = []; } }
  return { app: "spir-supply-full", version: 1, at: Date.now(), data, images };
}
export const backupFileName = (at = Date.now()) => {
  const d = new Date(at);
  return `spir-backup-${todayYmd()}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}.json`;
};
export function isFullBackup(x: unknown): x is FullBackup {
  const b = x as Partial<FullBackup>;
  return !!b && b.app === "spir-supply-full" && typeof b.data === "object" && !!b.data;
}
/** Restore a full backup: every station's data in the file replaces this device's; pictures are added. */
export async function importAll(raw: unknown): Promise<boolean> {
  if (!isFullBackup(raw)) return false;
  for (const [k, v] of Object.entries(raw.data)) if (kvIsData(k) && typeof v === "string") kvSet(k, v);
  if (Array.isArray(raw.images) && raw.images.length) { try { await (await import("@/lib/guide/media")).importImages(raw.images); } catch { /* pictures optional */ } }
  await kvFlush();
  return true;
}
