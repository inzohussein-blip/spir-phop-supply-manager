import { SignJWT, jwtVerify } from "jose";
import type { LicenseModule } from "./modules";
import { authSecret } from "@/lib/auth/secret";

/**
 * Cookie that lets a licensed device open the full admin panel. Issued with the device license
 * (only when the lab code includes "admin"), checked by the middleware. Edge-safe: HS256 with
 * AUTH_SECRET (the same secret as the login session).
 */
const secret = () => new TextEncoder().encode("lab-admin-license:" + authSecret());

/** Cookies last at most a week, so a stopped code or removed panel takes effect soon. */
export const ADMIN_COOKIE_MAX_MS = 7 * 86_400_000;

export async function signAdminCookie(v: { lid: string; mods: LicenseModule[]; until: number }): Promise<string> {
  return new SignJWT({ lid: v.lid, mods: v.mods, until: v.until })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Math.min(v.until, Date.now() + ADMIN_COOKIE_MAX_MS) / 1000))
    .sign(secret());
}

/** The lab code a genuine, unexpired admin-panel cookie belongs to (null otherwise). */
export async function adminCookieLid(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const ok = Array.isArray(payload.mods) && payload.mods.includes("admin") && Number(payload.until) > Date.now();
    return ok && typeof payload.lid === "string" ? payload.lid : null;
  } catch {
    return null;
  }
}

/** True when the cookie is genuine, unexpired and grants the admin panel. */
export async function adminCookieValid(token: string | undefined): Promise<boolean> {
  return (await adminCookieLid(token)) !== null;
}
