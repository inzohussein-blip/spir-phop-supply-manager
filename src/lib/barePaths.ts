/**
 * The pages drawn without the admin panel's frame (sidebar, top bar): the sign-in, the welcome
 * page, the local stations, the owner's window and the public pages. Shared by the root layout
 * (which draws the frame on a full load) and the browser (which reloads when a move crosses
 * between a framed and a bare page — the root layout is not redrawn on in-app moves).
 */
const PREFIXES = ["/login", "/station", "/accounts", "/stats", "/orders", "/shop", "/guide", "/store", "/roster", "/sync", "/reps", "/mandoob", "/about", "/license", "/verify"];
const EXACT = ["/welcome", "/connect-db"];

export function isBarePath(pathname: string): boolean {
  if (EXACT.includes(pathname)) return true;
  return PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
