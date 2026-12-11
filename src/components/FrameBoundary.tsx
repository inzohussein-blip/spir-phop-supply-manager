"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { isBarePath } from "@/lib/barePaths";
import { canAccess } from "@/lib/permissions";

/**
 * The root layout draws the panel's frame (sidebar, top bar) on a full page load only: an in-app
 * move from a bare page (welcome, sign-in, a station) into the panel — or back — would keep the
 * old frame (the panel without its menu and «خروج», or a station inside the panel's frame).
 * Such a move is finished as a full load, so the frame always fits the page.
 */
export function FrameBoundary({ bare }: { bare: boolean }) {
  const path = usePathname();
  const first = useRef(path);
  useEffect(() => {
    if (path !== first.current && isBarePath(path) !== bare) window.location.replace(window.location.href);
  }, [path, bare]);
  return null;
}

/** The page, or «لا تملك صلاحية» — checked on every move between the panel's pages (not only on
 *  a full load; the proxy turns such a request back as well). */
export function AccessGuard({ role, children }: { role: string; children: React.ReactNode }) {
  const path = usePathname();
  if (canAccess(path, role)) return <>{children}</>;
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-line bg-surface p-8 text-center shadow-sm" data-testid="no-access">
      <div className="mb-2 text-lg font-bold">لا تملك صلاحية الوصول</div>
      <p className="text-sm text-muted">هذه الصفحة مقيّدة بدورك الحالي ({role}). راجع مدير النظام.</p>
    </div>
  );
}
