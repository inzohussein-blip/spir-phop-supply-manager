import "server-only";
import { timingSafeEqual, createHash } from "node:crypto";
import os from "node:os";
import { licensingEnabled } from "@/lib/license/env";

/**
 * «خادم الشبكة المحلية»: the company runs this app on one of its own computers (no internet needed;
 * see README → «التشغيل على حاسوب الشركة») with LAN_HUB_KEY set. Its other computers open the app
 * from it and sync through it with that key. Only on a server without lab codes (a company's own
 * installation): the hosted site never serves as a hub.
 */
const key = () => (process.env.LAN_HUB_KEY ?? "").trim();
export const hubOn = () => key().length >= 8 && !licensingEnabled();
const digest = (s: string) => createHash("sha256").update(s).digest();
export function hubKeyMatches(v: unknown): boolean {
  if (!hubOn() || typeof v !== "string" || !v) return false;
  return timingSafeEqual(digest(v), digest(key()));
}

/** This computer's addresses on the company's network (IPv4, not loopback): what a phone on the same
 *  Wi-Fi opens. Private ranges first (192.168…, 10…, 172.16–31…). */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  const priv = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return [...new Set(out)].sort((a, b) => Number(priv(b)) - Number(priv(a)));
}
