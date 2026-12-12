import { NextResponse, type NextRequest } from "next/server";
import { licensingEnabled, licenseRunning, attemptsBlocked, noteAttempt } from "@/lib/license/server";
import { ipOf } from "@/lib/license/owner";
import { LabDbError, toLabError } from "@/lib/sync/pg";
import { parseShopKey, readPhoto, readShop, shopMatches, shopStore } from "@/lib/orders/server";
import { hubOn } from "@/lib/sync/hub";
import { HUB_LID } from "@/lib/reps/hub";

/**
 * «صفحة الطلب»: the shop's public page. A customer opens the shop's link, sees its products in
 * stock and the suppliers it buys from, and sends an order (products, links to products or a whole
 * cart) that reaches the shop's «الطلبات أونلاين». They can follow their orders by phone number.
 * A link of another company, a shop that closed its page, or a wrong secret gets nothing.
 */
export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });
const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const phoneKey = (p: string) => p.replace(/\D/g, "").slice(-10);

export async function POST(req: NextRequest) {
  const local = !licensingEnabled() && hubOn();
  if (!licensingEnabled() && !local) return json({ ok: false, error: "disabled" }, 400);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  const ip = ipOf(req.headers);
  if (await attemptsBlocked("login", `shop|${ip}`, 30)) return json({ ok: false, error: "too_many" }, 429);
  const k = parseShopKey(b.key);
  const refuse = async () => { await noteAttempt("login", `shop|${ip}`); return json({ ok: false, error: "bad_link" }, 403); };
  if (!k || (local ? k.lid !== HUB_LID : !(await licenseRunning(k.lid)))) return refuse();
  try {
    const q = await shopStore(k.lid);
    const shop = await readShop(q);
    if (!shop || !shopMatches(shop, k.secret)) return refuse();
    if (!shop.open) return json({ ok: false, error: "closed", name: shop.name, phone: shop.phone }, 403);
    const { hash: _hash, ...pub } = shop;
    void _hash;

    if (b.op === "catalog") return json({ ok: true, shop: pub });

    if (b.op === "order") {
      // Every order counts towards the address's limit (an order page is not a place to flood).
      await noteAttempt("login", `shop|${ip}`);
      const name = str(b.name, 120), phone = str(b.phone, 40), city = str(b.city, 60), address = str(b.address, 300);
      if (!name || phoneKey(phone).length < 7) return json({ ok: false, error: "bad_contact" }, 400);
      const lines = (Array.isArray(b.lines) ? b.lines.slice(0, 100) : []).map((x) => x as { itemId?: unknown; qty?: unknown; options?: unknown }).map((x) => {
        const it = shop.items.find((i) => i.id === String(x.itemId ?? ""));
        const qty = Math.round(Number(x.qty));
        if (!it || it.stock === "out" || !(qty > 0) || qty > 1000) return null;
        return { itemId: it.id, name: it.name, qty, price: it.price, options: str(x.options, 120) };
      }).filter(Boolean) as { qty: number; price: number }[];
      const links = shop.links ? (Array.isArray(b.links) ? b.links.slice(0, 50) : []).map((x) => x as { url?: unknown; qty?: unknown; options?: unknown; platformId?: unknown }).map((x) => {
        const url = str(x.url, 1000);
        if (!/^https?:\/\/\S+$/i.test(url)) return null;
        const qty = Math.max(1, Math.min(100, Math.round(Number(x.qty)) || 1));
        const platform = shop.platforms.find((p) => p.id === String(x.platformId ?? ""));
        return { url, qty, options: str(x.options, 120), platformId: platform?.id ?? null };
      }).filter(Boolean) : [];
      const cartUrl = shop.links ? str(b.cartUrl, 1000) : "";
      if (cartUrl && !/^https?:\/\/\S+$/i.test(cartUrl)) return json({ ok: false, error: "bad_url" }, 400);
      if (!lines.length && !links.length && !cartUrl) return json({ ok: false, error: "no_lines" }, 400);
      const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
      const cid = typeof b.cid === "string" && /^[\w-]{8,64}$/.test(b.cid) ? b.cid : null;
      const r = await q.query(`insert into shop_orders (cid, name, phone, city, address, lines, links, cart_url, notes, total) values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10)
        on conflict (cid) do nothing returning id, created_at`,
        [cid, name, phone, city, address, JSON.stringify(lines), JSON.stringify(links), cartUrl || null, str(b.notes, 600) || null, total]);
      return json({ ok: true, id: r.rows[0]?.id ?? null });
    }

    // A customer follows their orders by the phone number they ordered with.
    if (b.op === "track") {
      const key = phoneKey(str(b.phone, 40));
      if (key.length < 7) return json({ ok: false, error: "bad_contact" }, 400);
      const r = await q.query(`select id, name, total::float, status, ref, reason, created_at, updated_at, jsonb_array_length(lines) + jsonb_array_length(links) as n
        from shop_orders where right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1 order by created_at desc limit 20`, [key]);
      return json({ ok: true, orders: r.rows });
    }
  } catch (e) {
    const err = e instanceof LabDbError ? e : toLabError(e);
    return json({ ok: false, error: err.code }, err.code === "needs_db" ? 409 : 502);
  }
  return json({ ok: false, error: "bad_request" }, 400);
}

/** A product's photo on the page (`?k=` the shop's link key, `img=` the product, `v=` its version). */
export async function GET(req: NextRequest) {
  const local = !licensingEnabled() && hubOn();
  if (!licensingEnabled() && !local) return new NextResponse(null, { status: 404 });
  const u = req.nextUrl.searchParams;
  const k = parseShopKey(u.get("k"));
  const id = String(u.get("img") ?? "").slice(0, 60);
  const ip = ipOf(req.headers);
  if (!k || !id || (await attemptsBlocked("login", `shop|${ip}`, 30))) return new NextResponse(null, { status: 404 });
  if (local ? k.lid !== HUB_LID : !(await licenseRunning(k.lid))) { await noteAttempt("login", `shop|${ip}`); return new NextResponse(null, { status: 404 }); }
  try {
    const q = await shopStore(k.lid);
    const shop = await readShop(q);
    if (!shop || !shopMatches(shop, k.secret)) { await noteAttempt("login", `shop|${ip}`); return new NextResponse(null, { status: 404 }); }
    const p = shop.items.some((i) => i.id === id && i.img) ? await readPhoto(q, id) : null;
    if (!p) return new NextResponse(null, { status: 404 });
    // The version is in the address, so a changed photo has a new address: the old one may be kept long.
    return new NextResponse(new Uint8Array(p.bytes), { headers: { "content-type": p.type, "cache-control": "public, max-age=604800, immutable" } });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
