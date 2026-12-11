"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { undoEdit } from "@/lib/panel/history";
import { panelPlace, snapshotDump, takeSnapshot } from "@/lib/panel/snapshots";
import { savePanelPrefs } from "@/lib/panel/prefs";
import { labCodeId, mergeDump } from "@/lib/db/lab";
import { FIELDS } from "@/lib/panel/history";

type Res = { ok: boolean; error?: string; msg?: string };

/** Undo one edit (admin): the fields not changed since go back. */
export async function undoHistory(id: string): Promise<Res> {
  const u = await requireRole();
  if (!u) return { ok: false, error: "للمدير فقط" };
  const r = await undoEdit(String(id), u.id);
  if (!r.ok) return { ok: false, error: r.error };
  await logAudit("history.undone", "history", String(id), { restored: r.restored, kept: r.kept });
  for (const p of ["/history", "/inventory", "/labs", "/suppliers", "/pos"]) revalidatePath(p);
  const name = (c: string) => Object.values(FIELDS).flat().find((f) => f.col === c)?.label ?? c;
  return { ok: true, msg: `أُرجع: ${(r.restored ?? []).map(name).join("، ")}${r.kept?.length ? ` — بقي كما هو (تغيّر بعده): ${r.kept.map(name).join("، ")}` : ""}` };
}

export async function snapshotNow(): Promise<Res> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  const r = await takeSnapshot("manual");
  revalidatePath("/settings");
  return r.ok ? { ok: true, msg: `حُفظت نسخة (${r.rows} سجل)` } : { ok: false, error: r.error };
}

/** Bring an automatic backup back in: what the panel lacks is added, nothing it has is changed. */
export async function restoreSnapshot(id: string): Promise<Res> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  const dump = await snapshotDump(String(id));
  const w = await panelPlace();
  if (!dump || !w) return { ok: false, error: "غير موجودة" };
  if ((dump.company ?? "") !== ((await labCodeId()) ?? "")) return { ok: false, error: "نسخة من لوحة أخرى" };
  const r = await mergeDump(w, dump);
  await logAudit("settings.snapshot_restore", "settings", String(id), r);
  revalidatePath("/", "layout");
  return { ok: true, msg: `أُضيف ${r.rows} سجل` };
}

export async function setAutoBackup(hours: number, keep: number): Promise<Res> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  await savePanelPrefs({ autoBackupHours: hours, autoBackupKeep: keep });
  revalidatePath("/settings");
  return { ok: true };
}
