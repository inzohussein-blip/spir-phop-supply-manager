"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { saveImage, saveSettings } from "@/lib/settings";
import type { ImageKind } from "@/lib/settings-shared";

/** Save the company identity and report customizer (admin only). */
export async function updateSettings(v: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  await saveSettings(v && typeof v === "object" ? v : {});
  await logAudit("settings.updated", "settings", null);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Set the logo, signature or stamp (a small data URL), or remove it (""). */
export async function updateImage(kind: string, dataUrl: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  if (kind !== "logo" && kind !== "signature" && kind !== "stamp") return { ok: false, error: "bad_kind" };
  if (!(await saveImage(kind as ImageKind, String(dataUrl ?? "")))) return { ok: false, error: "الصورة غير مناسبة — اختر PNG أو JPG أصغر" };
  await logAudit(`settings.${kind}`, "settings", null, { removed: !dataUrl });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The panel's credit days and trash days (admin only). */
export async function updatePanelPrefs(v: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole())) return { ok: false, error: "للمدير فقط" };
  const { savePanelPrefs } = await import("@/lib/panel/prefs");
  await savePanelPrefs(v && typeof v === "object" ? v : {});
  await logAudit("settings.panel", "settings", null, v);
  revalidatePath("/", "layout");
  return { ok: true };
}
