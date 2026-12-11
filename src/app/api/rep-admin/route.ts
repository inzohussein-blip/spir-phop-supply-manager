import { NextResponse, type NextRequest } from "next/server";
import { licensingEnabled, deviceFromToken, setRepCodes } from "@/lib/license/server";
import { LabDbError, toLabError } from "@/lib/sync/pg";
import { cleanState, repStore, writeState } from "@/lib/reps/server";
import { hubKeyMatches, hubOn } from "@/lib/sync/hub";
import { HUB_LID } from "@/lib/reps/hub";

/**
 * «محطة المندوب» online: the company's station publishes its reps and price list, and receives the
 * orders its reps send. Only a device presenting the company's signed license; everything in the
 * company's own database.
 */
export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });
const STATUSES = ["new", "accepted", "done", "rejected"];

export async function POST(req: NextRequest) {
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  // A company's local copy: its computers prove themselves with the local network key instead of a company code.
  let who: Awaited<ReturnType<typeof deviceFromToken>>;
  if (licensingEnabled()) who = await deviceFromToken(b.token, b.device);
  else if (hubOn()) who = hubKeyMatches(b.hub) ? ({ ok: true, lid: HUB_LID } as never) : { ok: false, error: "bad_hub_key" };
  else return json({ ok: false, error: "disabled" }, 400);
  if (!who.ok) return json({ ok: false, error: who.error }, 403);
  try {
    const q = await repStore(who.lid);
    if (b.op === "publish") {
      const s = cleanState(b.state);
      if (!s) return json({ ok: false, error: "bad_request" }, 400);
      await writeState(q, s);
      // The short sign-in codes: only their hashes, so the rep window finds the company and rep.
      const codes = (Array.isArray(b.codes) ? b.codes : []).map((c) => c as { hash?: unknown; repId?: unknown })
        .map((c) => ({ hash: String(c.hash ?? ""), repId: String(c.repId ?? "") })).filter((c) => s.reps.some((r) => r.id === c.repId && r.active));
      await setRepCodes(who.lid, codes);
      return json({ ok: true, at: s.at });
    }
    if (b.op === "orders") {
      const r = await q.query(`select id, rep_id, rep_name, lab_id, lab_name, lines, notes, total::float, status, ref, created_at, updated_at
        from rep_orders order by created_at desc limit 300`);
      return json({ ok: true, orders: r.rows });
    }
    if (b.op === "status") {
      const id = String(b.id ?? ""), status = String(b.status ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || !STATUSES.includes(status)) return json({ ok: false, error: "bad_request" }, 400);
      await q.query(`update rep_orders set status = $2, ref = coalesce($3, ref), reason = coalesce($4, reason), updated_at = now() where id = $1`, [id, status, String(b.ref ?? "").slice(0, 60) || null, String(b.reason ?? "").trim().slice(0, 300) || null]);
      return json({ ok: true });
    }
    // What the reps sent besides orders: visits, payments taken, fault tickets.
    if (b.op === "events") {
      const r = await q.query(`select id, rep_id, rep_name, kind, lab_id, lab_name, data, status, reason, ref, created_at, updated_at
        from rep_events order by created_at desc limit 500`);
      return json({ ok: true, events: r.rows });
    }
    if (b.op === "event") {
      const id = String(b.id ?? ""), status = String(b.status ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || !["new", "confirmed", "rejected", "seen"].includes(status)) return json({ ok: false, error: "bad_request" }, 400);
      await q.query(`update rep_events set status = $2, ref = coalesce($3, ref), reason = coalesce($4, reason), updated_at = now() where id = $1`, [id, status, String(b.ref ?? "").slice(0, 60) || null, String(b.reason ?? "").trim().slice(0, 300) || null]);
      return json({ ok: true });
    }
  } catch (e) {
    const err = e instanceof LabDbError ? e : toLabError(e);
    return json({ ok: false, error: err.code }, err.code === "needs_db" ? 409 : 502);
  }
  return json({ ok: false, error: "bad_request" }, 400);
}
