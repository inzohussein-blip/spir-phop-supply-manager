import { NAV_ITEMS, type Role } from "@/lib/nav";

/**
 * Server-side access check: can this role open this path? Detail routes inherit
 * their base nav item's roles (longest-prefix match). Unknown routes are
 * allowed (auth is enforced separately by the proxy).
 */
export function canAccess(pathname: string, role: string): boolean {
  if (role === "admin") return true;
  // A rep opens only the pages that name the role (by default «طلب مندوب»): no statistics, no
  // records, and no route outside the menu.
  if (role === "rep") return NAV_ITEMS.some((it) => it.roles?.includes("rep") && (pathname === it.href || pathname.startsWith(it.href + "/")));
  if (pathname === "/") return true;

  let match: (typeof NAV_ITEMS)[number] | null = null;
  for (const it of NAV_ITEMS) {
    if (it.href === "/") continue;
    if (pathname === it.href || pathname.startsWith(it.href + "/")) {
      if (!match || it.href.length > match.href.length) match = it;
    }
  }
  if (!match) return true;
  return !match.roles || match.roles.includes(role as Role);
}
