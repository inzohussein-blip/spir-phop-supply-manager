import { NextResponse, type NextRequest } from "next/server";
import { adminCookieValid } from "@/lib/license/adminCookie";
import { ADMIN_LICENSE_COOKIE } from "@/lib/license/modules";
import { licensingEnabled, localLicenseOn } from "@/lib/license/env";
import { jwtVerify } from "jose";
import { authSecret } from "@/lib/auth/secret";
import { canAccess } from "@/lib/permissions";
import { REP_HOME } from "@/lib/nav";
import { adminPanelOpen } from "@/lib/adminPanel";

/** The signed sign-in's role (its signature checked here too: the layout's own check does not run
 *  when the app moves between pages, so a forged cookie or a «مندوب» account must stop here). */
async function sessionRole(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(authSecret()));
    const role = (payload.user as { role?: unknown } | undefined)?.role;
    return typeof role === "string" ? role : "";
  } catch {
    return null;
  }
}

/**
 * Sets x-pathname (so the server layout can detect the current route) and does
 * a lightweight auth gate: unauthenticated visitors are redirected to /login.
 * The signature is checked here; the account itself (active, its current role) server-side.
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isLogin = pathname === "/login";
  // Public routes that need no login: the version chooser (portal) and the offline
  // local stations (sales, accounts, statistics, orders, purchasing, staff) — all
  // browser-storage only, no database.
  // Whole path segments only, so e.g. "/stations-x" or "/storeroom" stay protected.
  const under = (base: string) => pathname === base || pathname.startsWith(base + "/");
  // /license is the owner's code manager (its own password, no lab login).
  const isPublic = ["/welcome", "/station", "/accounts", "/stats", "/orders", "/shop", "/guide", "/store", "/roster", "/sync", "/reps", "/mandoob", "/about", "/license", "/signup", "/connect-db", "/verify"].some(under);

  if (isPublic) {
    const res = NextResponse.next();
    res.headers.set("x-pathname", pathname);
    return res;
  }

  // The full admin panel is switched off («قريباً», see lib/adminPanel): every one of its pages (login
  // included) leads back to the portal. ADMIN_PANEL_OPEN=1 opens it again.
  if (!adminPanelOpen()) {
    const url = req.nextUrl.clone();
    url.pathname = "/welcome";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Lab codes switched on: the full admin panel (login included) opens only on a device whose
  // lab code includes it — the cookie comes with the device license (see /api/license).
  // The same in a local-copy package (activated without internet: the cookie comes from /api/license/local).
  if ((licensingEnabled() || localLicenseOn()) && !(await adminCookieValid(req.cookies.get(ADMIN_LICENSE_COOKIE)?.value))) {
    const url = req.nextUrl.clone();
    url.pathname = "/welcome";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const role = await sessionRole(req.cookies.get("lab_session")?.value);
  const hasSession = role !== null;
  if (!hasSession && !isLogin) {
    // Unauthenticated visitors land on the version chooser, not the login form.
    const url = req.nextUrl.clone();
    url.pathname = "/welcome";
    return NextResponse.redirect(url);
  }
  if (hasSession && isLogin) {
    const url = req.nextUrl.clone();
    url.pathname = role === "rep" ? REP_HOME : "/";
    return NextResponse.redirect(url);
  }
  // A «مندوب» account opens only its own pages.
  if (role === "rep" && !canAccess(pathname, "rep")) {
    const url = req.nextUrl.clone();
    url.pathname = REP_HOME;
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Another role opens only its own pages, also when the app fetches a page while moving between
  // pages (the layout's own check runs on a full load only): the page is not even rendered.
  if (role && role !== "admin" && role !== "rep" && !isLogin && !canAccess(pathname, role)) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "?denied=1";
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  res.headers.set("x-pathname", pathname);
  return res;
}

export const config = {
  // Run on everything except Next internals, API routes, static files
  // (anything with a file extension, e.g. /app-logo.png, /sw.js) — those must
  // be served without an auth redirect so public pages can load their assets —
  // and the local stations (public, static files from the CDN: nothing to check,
  // and nothing should run on the server when they open).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api|(?:welcome|station|accounts|stats|orders|shop|guide|store|roster|sync|reps|mandoob|about)(?:/|$)|.*\\.[\\w]+$).*)"],
};
