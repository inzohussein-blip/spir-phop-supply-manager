import { NextResponse } from "next/server";
import { licensingEnabled, publicKey } from "@/lib/license/server";

/** The provider's public signing key (never the private one): built into a local-copy package by
 *  scripts/make-local-package.mjs, which then checks activation codes signed with it, offline. */
export const dynamic = "force-dynamic";

export async function GET() {
  if (!licensingEnabled()) return NextResponse.json({ ok: false, error: "disabled" }, { status: 404 });
  const pub = await publicKey();
  return NextResponse.json({ ok: true, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } }, { headers: { "cache-control": "no-store" } });
}
