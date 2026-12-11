/**
 * The secret that signs sign-ins and admin-panel cookies (AUTH_SECRET). Edge-safe.
 *
 * Without AUTH_SECRET a fixed development key would let anyone forge a sign-in or a company's
 * panel cookie, so in production a missing secret is replaced by a random one for this server
 * process: nothing can be forged, and people only have to sign in again after a restart. Set
 * AUTH_SECRET (a long random string) for sign-ins that last.
 */
const DEV_KEY = "dev-insecure-key-change-me-in-production-00000000";
const g = globalThis as unknown as { __authFallback?: string };

export function authSecret(): string {
  const s = (process.env.AUTH_SECRET ?? "").trim();
  if (s) return s;
  if (process.env.NODE_ENV !== "production") return DEV_KEY;
  if (!g.__authFallback) {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    g.__authFallback = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
    console.warn("AUTH_SECRET is not set: sign-ins last only until the server restarts.");
  }
  return g.__authFallback;
}
