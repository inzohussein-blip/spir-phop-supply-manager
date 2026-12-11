import { NextResponse, type NextRequest } from "next/server";
import { check, licensingEnabled, signRefusal } from "@/lib/license/server";
import { licenseStatus } from "@/lib/license/status";
import { deviceReply } from "../license/device";

/**
 * The one request a device makes to the site in a day (lib/license/client → dailyCheck): the site's
 * build (a newer version for the saved copy), whether lab codes are on, and this device's license
 * re-signed (an extension, stations changed, a stop) — what /local-build.json, /api/license and
 * /api/license/check each answered.
 */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let lid = "", device = "", version = "";
  try { const b = await req.json(); lid = String(b?.lid ?? ""); device = String(b?.device ?? ""); version = String(b?.version ?? ""); } catch { /* empty */ }
  const status = await licenseStatus();
  let license: Record<string, unknown> | null = null;
  const cookies: string[] = [];
  if (lid && device && licensingEnabled()) {
    const r = await check(lid, device, version);
    // A refusal carries the provider's signature: the device locks only on that (see license/client).
    const proof = r.ok ? null : await signRefusal(lid, device, r.error).catch(() => null);
    const inner = await deviceReply(r, 200, proof ? { proof } : undefined);
    license = { ...(await inner.json()), status: inner.status };
    cookies.push(...inner.headers.getSetCookie());
  }
  const res = NextResponse.json({ build: process.env.LAB_BUILD ?? "", ...status, license }, { headers: { "cache-control": "no-store" } });
  for (const c of cookies) res.headers.append("set-cookie", c);
  return res;
}
