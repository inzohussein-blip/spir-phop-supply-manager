import { NextResponse, type NextRequest } from "next/server";
import { check, licensingEnabled, signRefusal } from "@/lib/license/server";
import { deviceReply } from "../device";

/** Periodic refresh from an activated device (extension, station changes, stop). */
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!licensingEnabled()) return NextResponse.json({ ok: false, error: "disabled" }, { status: 400 });
  let lid = "", device = "", version = "";
  try { const b = await req.json(); lid = String(b?.lid ?? ""); device = String(b?.device ?? ""); version = String(b?.version ?? ""); } catch { /* empty */ }
  if (!lid || !device) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const r = await check(lid, device, version);
  // A refusal carries the provider's signature: the device locks only on that (see license/client).
  const proof = r.ok ? null : await signRefusal(lid, device, r.error).catch(() => null);
  return deviceReply(r, 200, proof ? { proof } : undefined);
}
