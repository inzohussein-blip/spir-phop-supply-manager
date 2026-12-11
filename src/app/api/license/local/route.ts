import { NextResponse, type NextRequest } from "next/server";
import { localLicenseOn } from "@/lib/license/env";
import { checkLocal } from "@/lib/license/local";
import { signAdminCookie, ADMIN_COOKIE_MAX_MS } from "@/lib/license/adminCookie";
import { ADMIN_LICENSE_COOKIE } from "@/lib/license/modules";

/** The local copy: a device presents its activation code (and renewal) — checked with the built-in
 *  key, kept for the company's other computers, and the admin-panel cookie when the code includes it. */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!localLicenseOn()) return NextResponse.json({ ok: false, error: "disabled" }, { status: 400 });
  let token = "", renew = "";
  try { const b = await req.json(); token = String(b?.token ?? ""); renew = typeof b?.renew === "string" ? b.renew : ""; } catch { /* empty */ }
  const r = await checkLocal(token, renew || undefined);
  const res = NextResponse.json(r.ok ? { ok: true, until: r.until, lab: r.lab } : r, { status: r.ok ? 200 : 403, headers: { "cache-control": "no-store" } });
  if (r.ok && r.mods.includes("admin")) {
    res.cookies.set(ADMIN_LICENSE_COOKIE, await signAdminCookie({ lid: r.lid, mods: r.mods, until: r.until }), {
      httpOnly: true, sameSite: "lax", path: "/",
      maxAge: Math.max(1, Math.floor(Math.min(r.until - Date.now(), ADMIN_COOKIE_MAX_MS) / 1000)),
    });
  } else res.cookies.delete(ADMIN_LICENSE_COOKIE);
  return res;
}
