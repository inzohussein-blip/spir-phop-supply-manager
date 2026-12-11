import { NextResponse, type NextRequest } from "next/server";
import { pairPut, pairTake } from "@/lib/license/server";
import { ipOf } from "@/lib/license/owner";

/** The handshake of «مزامنة الموبايل»'s direct link: one device leaves its connection card, the other
 *  takes it (read once, gone within minutes). Never company data — see pairPut. */
export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: { "cache-control": "no-store" } });
const ID = /^[A-Za-z0-9_-]{20,64}$/;
const SLOTS = new Set(["offer", "answer"]);

export async function POST(req: NextRequest) {
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* empty */ }
  const id = String(b.id ?? ""), slot = String(b.slot ?? ""), data = typeof b.data === "string" ? b.data : "";
  if (!ID.test(id) || !SLOTS.has(slot) || !data || data.length > 8000) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const r = await pairPut(id, slot as "offer" | "answer", data, ipOf(req.headers));
    return r === "ok" ? json({ ok: true }) : json({ ok: false, error: "busy" }, 429);
  } catch { return json({ ok: false, error: "unavailable" }, 503); }
}

export async function GET(req: NextRequest) {
  const u = new URL(req.url);
  const id = u.searchParams.get("id") ?? "", slot = u.searchParams.get("slot") ?? "";
  if (!ID.test(id) || !SLOTS.has(slot)) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const data = await pairTake(id, slot as "offer" | "answer");
    return json({ ok: true, data });
  } catch { return json({ ok: false, error: "unavailable" }, 503); }
}
