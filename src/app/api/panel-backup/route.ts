import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { dumpPlace, isPanelDump, labCodeId, labTarget, mergeDump, type Where } from "@/lib/db/lab";
import { adminDbError } from "@/lib/db/labErrors";
import { licensingEnabled } from "@/lib/license/env";
import { snapshotDump } from "@/lib/panel/snapshots";

export const dynamic = "force-dynamic";

/** Where this request's panel keeps its data: the lab code's place, or the site's own database
 *  (only while lab codes are off — with them on, a request without a company's code gets nothing). */
const place = async (): Promise<Where | null> => {
  const t = await labTarget();
  if (t) return t.where;
  return licensingEnabled() ? null : { schema: "public" };
};
const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

/** «نسخة احتياطية للوحة»: the whole panel as one file, kept on the company's computer (admin only);
 *  with ?snap=<id>, one of the automatic backups kept in the panel. */
export async function GET(req: Request) {
  if (!(await requireRole())) return fail("للمدير فقط", 403);
  try {
    const w = await place();
    if (!w) return fail("للمدير فقط", 403);
    const snap = new URL(req.url).searchParams.get("snap");
    const dump = snap ? await snapshotDump(snap) : { ...(await dumpPlace(w)), company: (await labCodeId()) ?? "" };
    if (!dump) return fail("غير موجودة", 404);
    await logAudit("settings.panel_backup", "settings", null);
    const d = new Date(dump.at).toISOString().slice(0, 10);
    return new Response(JSON.stringify(dump), {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="spir-panel-${d}.json"`, "cache-control": "no-store" },
    });
  } catch (e) {
    return fail(adminDbError((e as { code?: string }).code ?? "db"), 500);
  }
}

/** Bring a backup file in: what the panel lacks is added, what it has is kept (admin only). */
export async function POST(req: Request) {
  if (!(await requireRole())) return fail("للمدير فقط", 403);
  const body = await req.json().catch(() => null);
  if (!isPanelDump(body)) return fail("الملف ليس نسخة احتياطية للوحة الإدارة");
  // One company's backup never goes into another company's panel.
  if ((body.company ?? "") !== ((await labCodeId()) ?? "")) return fail("هذه النسخة من لوحة شركة أخرى — لا تُدخل هنا.", 403);
  try {
    const w = await place();
    if (!w) return fail("للمدير فقط", 403);
    const r = await mergeDump(w, body);
    await logAudit("settings.panel_restore", "settings", null, r);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return fail(adminDbError((e as { code?: string }).code ?? "db"), 500);
  }
}
