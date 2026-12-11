import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { authSecret } from "@/lib/auth/secret";
import { labCodeId } from "@/lib/db/lab";

/**
 * Documents checked by their QR code (after spir-lab-manager): the code holds a link to
 * /verify/<token>, the token naming the document and the company's section, signed with the
 * site's secret — so a link cannot be made up for another document or another company, and
 * nothing private is in it.
 */
export type VerifyKind = "s" | "l"; // invoice | authorization letter
const sig = (body: string) => createHmac("sha256", authSecret()).update(`verify:${body}`).digest("base64url").slice(0, 24);

export function makeToken(k: VerifyKind, id: string, lid: string | null): string {
  const body = Buffer.from(JSON.stringify([k, id, lid ?? ""])).toString("base64url");
  return `${body}.${sig(body)}`;
}

export function readToken(token: string): { k: VerifyKind; id: string; lid: string } | null {
  const [body, mac] = String(token ?? "").split(".");
  if (!body || !mac || body.length > 300) return null;
  const want = Buffer.from(sig(body)), got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const [k, id, lid] = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if ((k !== "s" && k !== "l") || !/^[0-9a-f-]{36}$/i.test(String(id)) || typeof lid !== "string") return null;
    return { k, id, lid };
  } catch {
    return null;
  }
}

/** The full link for a document's QR code (this site's address, this company's section). */
export async function verifyUrl(k: VerifyKind, id: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.|\[::1\])/.test(host) ? "http" : "https");
  return `${proto}://${host}/verify/${makeToken(k, id, await labCodeId())}`;
}
