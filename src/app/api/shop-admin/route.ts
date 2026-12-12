import { NextResponse, type NextRequest } from "next/server";
import { licensingEnabled, deviceFromToken } from "@/lib/license/server";
import { LabDbError, toLabError } from "@/lib/sync/pg";
import { cleanPhotos, cleanShop, shopStore, writePhotos, writeShop } from "@/lib/orders/server";
import { hubKeyMatches, hubOn } from "@/lib/sync/hub";
import { HUB_LID } from "@/lib/reps/hub";

/**
 * «الطلبات أونلاين ← صفحة الطلب»: the shop's station publishes its order page and takes the orders
 * customers sent. Only a device presenting the company's signed license (or, on the company's
 * local copy, its local network key); everything in the company's own database.
 */
export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });
// Where the order is, as the customer sees it when they follow it.
const STATUSES = ["new", "taken", "confirmed", "ordered", "shipped", "arrived", "ready", "out", "delivered", "returned", "cancelled", "rejected"];

export async function POST(req: NextRequest) {
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  let who: Awaited<ReturnType<typeof deviceFromToken>>;
  if (licensingEnabled()) who = await deviceFromToken(b.token, b.device);
  else if (hubOn()) who = hubKeyMatches(b.hub) ? ({ ok: true, lid: HUB_LID } as never) : { ok: false, error: "bad_hub_key" };
  else return json({ ok: false, error: "disabled" }, 400);
  if (!who.ok) return json({ ok: false, error: who.error }, 403);
  try {
    const q = await shopStore(who.lid);
    if (b.op === "publish") {
      const s = cleanShop(b.state);
      if (!s) return json({ ok: false, error: "bad_request" }, 400);
      await writeShop(q, s);
      await writePhotos(q, cleanPhotos(b.photos, s));
      return json({ ok: true, at: s.at, lid: who.lid });
    }
    if (b.op === "orders") {
      const r = await q.query(`select id, name, phone, city, address, lines, links, cart_url, notes, total::float, status, ref, created_at
        from shop_orders where status = 'new' order by created_at limit 200`);
      return json({ ok: true, orders: r.rows });
    }
    if (b.op === "status") {
      const id = String(b.id ?? ""), status = String(b.status ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id) || !STATUSES.includes(status)) return json({ ok: false, error: "bad_request" }, 400);
      await q.query(`update shop_orders set status = $2, ref = coalesce($3, ref), reason = coalesce($4, reason), updated_at = now() where id = $1`,
        [id, status, String(b.ref ?? "").slice(0, 60) || null, String(b.reason ?? "").trim().slice(0, 300) || null]);
      return json({ ok: true });
    }
  } catch (e) {
    const err = e instanceof LabDbError ? e : toLabError(e);
    return json({ ok: false, error: err.code }, err.code === "needs_db" ? 409 : 502);
  }
  return json({ ok: false, error: "bad_request" }, 400);
}
