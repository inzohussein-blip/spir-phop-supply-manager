import "server-only";
import { gzipSync, gunzipSync } from "node:zlib";
import { query, queryOne } from "@/lib/db";
import { dumpPlace, labTarget, labCodeId, type Where, type PanelDump } from "@/lib/db/lab";
import { licensingEnabled } from "@/lib/license/env";
import { ensurePanel } from "./schema";
import { getPanelPrefs } from "./prefs";

/**
 * The panel's automatic backups (after spir-lab-manager): the whole panel, compressed, kept in
 * the panel itself every few hours (Settings), the last few only. Taken while someone uses the
 * panel (no timer runs on the server); each one is downloaded or brought back from Settings.
 */
export async function panelPlace(): Promise<Where | null> {
  const t = await labTarget();
  if (t) return t.where;
  return licensingEnabled() ? null : { schema: "public" };
}

const g = globalThis as unknown as { __snapBusy?: Set<string> };
const busy = (g.__snapBusy ??= new Set());

export async function takeSnapshot(kind: "auto" | "manual"): Promise<{ ok: boolean; rows?: number; error?: string }> {
  await ensurePanel();
  const w = await panelPlace();
  if (!w) return { ok: false, error: "لا لوحة هنا" };
  const key = JSON.stringify(w);
  if (busy.has(key)) return { ok: false, error: "نسخة قيد الإنشاء" };
  busy.add(key);
  try {
    const dump = { ...(await dumpPlace(w)), company: (await labCodeId()) ?? "" };
    const rows = Object.values(dump.tables).reduce((a, t) => a + t.length, 0);
    const data = gzipSync(Buffer.from(JSON.stringify(dump))).toString("base64");
    await query(`insert into panel_snapshots (kind, rows, bytes, data) values ($1,$2,$3,$4)`, [kind, rows, data.length, data]);
    const keep = (await getPanelPrefs()).autoBackupKeep;
    await query(`delete from panel_snapshots where id in (select id from panel_snapshots order by at desc offset $1)`, [keep]);
    return { ok: true, rows };
  } finally {
    busy.delete(key);
  }
}

/** A backup when the last one is older than the schedule (called as the panel is used). */
export async function maybeAutoSnapshot(): Promise<void> {
  const hours = (await getPanelPrefs()).autoBackupHours;
  if (!hours) return;
  await ensurePanel();
  const last = await queryOne<{ age: number }>(`select extract(epoch from now() - max(at))::float as age from panel_snapshots`);
  if (last?.age != null && last.age < hours * 3600) return;
  await takeSnapshot("auto").catch(() => undefined);
}

export async function listSnapshots() {
  await ensurePanel();
  return query<{ id: string; at: string; kind: string; rows: number; bytes: number }>(`select id, at::text, kind, rows, bytes from panel_snapshots order by at desc`);
}

export async function snapshotDump(id: string): Promise<PanelDump | null> {
  await ensurePanel();
  const r = await queryOne<{ data: string }>(`select data from panel_snapshots where id = $1`, [/^[0-9a-f-]{36}$/i.test(id) ? id : null]);
  if (!r) return null;
  return JSON.parse(gunzipSync(Buffer.from(r.data, "base64")).toString("utf8")) as PanelDump;
}
