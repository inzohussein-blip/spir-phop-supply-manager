"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Menu, X, ChevronLeft, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { readLS } from "@/lib/local/util";
import { useSideCollapsed, SideCollapseButton, SideReopenButton } from "@/components/local/SideCollapse";
import { setShellNav, useUi } from "@/lib/local/ui";
import { AppSidebarNew } from "@/components/local/AppSidebarNew";

export interface SideItem { href: string; label: string; hint: string; icon: LucideIcon; exact?: boolean; /** Other pages this entry stands for (highlighted on them too). */ also?: string[]; /** Read from this device's data once mounted (a feature switched off hides it). */ show?: () => boolean; /** Only in the new green look (never drawn in the classic one). */ ui?: "new" }
export interface SideSection { title: string; items: SideItem[] }
export interface SideBadge { n: number; tone?: "brand" | "warn" | "danger" | "info"; testid?: string; title?: string }
/** Numbers beside a menu item (one or several), by its href. */
export type SideBadges = Record<string, SideBadge | SideBadge[]>;
const BADGE_TONE = { brand: "bg-brand-light text-brand-dark", warn: "bg-amber-500 text-white", danger: "bg-red-600 text-white", info: "bg-sky-600 text-white" };

/**
 * Sidebar shared by the standalone local stations (quality, roster…). Each
 * station passes its own sections and a badge function; data never mixes.
 * Desktop: sticky column. Phone: top bar + slide-in drawer.
 */
export function AppSidebar({
  appName, appTag, icon: AppIcon, sections: allSections, getBadges, footerNote, home = true,
}: {
  appName: string;
  appTag: string;
  icon: LucideIcon;
  sections: SideSection[];
  getBadges?: () => SideBadges;
  footerNote?: string;
  /** The link to the stations' home page (not on a doctor's device, which has no lab code). */
  home?: boolean;
}) {
  const pathname = usePathname();
  const uiNow = useUi();
  // Entries of the new look only are left out of the classic look altogether.
  const sections = useMemo(() => (uiNow !== "new" && allSections.some((sec) => sec.items.some((it) => it.ui === "new"))
    ? allSections.map((sec) => ({ ...sec, items: sec.items.filter((it) => it.ui !== "new") })) : allSections), [uiNow, allSections]);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useSideCollapsed();
  const [badges, setBadges] = useState<SideBadges>({});
  const [hidden, setHidden] = useState<string[]>([]);
  const [logo, setLogo] = useState("");
  const ui = uiNow;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setOpen(false);
    // The company's logo (sales station → Settings → «الشركة») at the top of every station's menu.
    const l = readLS<{ logo?: unknown }>("station.settings.v1", {}).logo;
    setLogo(typeof l === "string" && l.startsWith("data:image/") ? l : "");
    if (getBadges) setBadges(getBadges());
    const next = sections.flatMap((s) => s.items).filter((it) => it.show && !it.show()).map((it) => it.href);
    setHidden((prev) => (prev.join() === next.join() ? prev : next));
  }, [pathname, getBadges, sections]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The new look's top bar searches this menu and lists its numbers as alerts.
  useEffect(() => {
    const links = sections.flatMap((sec) => sec.items).filter((it) => !hidden.includes(it.href))
      .map((it) => ({ href: it.href, label: it.label, hint: it.hint, icon: it.icon, n: ([] as SideBadge[]).concat(badges[it.href] ?? []).reduce((a, b) => a + (b.n > 0 ? b.n : 0), 0) }));
    setShellNav({ app: appName, links });
  }, [appName, sections, hidden, badges]);

  const isActive = (it: SideItem) => (it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/")) || !!it.also?.some((p) => pathname === p || pathname.startsWith(p + "/"));
  const current = sections.flatMap((s) => s.items).find(isActive)?.label ?? appName;

  return (
    <>
      <div className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur md:hidden">
        <button onClick={() => setOpen(true)} aria-label="فتح القائمة" className="grid size-10 place-items-center rounded-xl border border-line bg-surface hover:bg-canvas">
          <Menu className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{current}</div>
          <div className="text-[11px] text-muted">{appName}</div>
        </div>
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white"><AppIcon className="size-[18px]" /></span>
      </div>

      <div onClick={() => setOpen(false)} className={cn("no-print fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] transition-opacity md:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} />

      {ui === "new" ? (
        <AppSidebarNew appName={appName} appTag={appTag} icon={AppIcon} sections={sections} footerNote={footerNote} home={home}
          open={open} setOpen={setOpen} collapsed={collapsed} setCollapsed={setCollapsed} badges={badges} hidden={hidden} logo={logo} isActive={isActive} />
      ) : (<>
      {collapsed && <SideReopenButton onClick={() => setCollapsed(false)} />}
      <aside
        className={cn(
          "no-print fixed inset-y-0 start-0 z-50 flex h-screen w-72 shrink-0 flex-col border-e border-line bg-surface shadow-[var(--shadow-pop)] transition-transform duration-200",
          "md:sticky md:top-0 md:z-auto md:translate-x-0 md:shadow-none",
          open ? "translate-x-0" : "translate-x-full",
          collapsed && "md:hidden"
        )}
      >
        <div className="px-4 pb-4 pt-5">
          <div className="flex items-center gap-3">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" data-testid="side-logo" className="size-11 shrink-0 rounded-2xl border border-line bg-white object-contain p-1" />
            ) : (
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-[0_6px_16px_-4px_color-mix(in_oklab,var(--color-brand)_60%,transparent)]">
                <AppIcon className="size-[22px]" />
              </span>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[15px] font-bold">{appName}</div>
              <div className="mt-1 inline-flex rounded-full bg-brand-light px-2 py-0.5 text-[10px] font-medium text-brand-dark">{appTag}</div>
            </div>
            <SideCollapseButton onClick={() => setCollapsed(true)} />
            <button onClick={() => setOpen(false)} aria-label="إغلاق القائمة" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink md:hidden"><X className="size-4" /></button>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-3">
          {sections.map((sec) => (
            <div key={sec.title}>
              <div className="mb-1.5 flex items-center gap-2 px-2.5 text-[11px] font-semibold text-muted">{sec.title}<span className="h-px flex-1 bg-line" /></div>
              <div className="flex flex-col gap-1">
                {sec.items.filter((it) => !hidden.includes(it.href)).map((it) => {
                  const active = isActive(it);
                  const Icon = it.icon;
                  const bs = ([] as SideBadge[]).concat(badges[it.href] ?? []).filter((x) => x.n > 0);
                  return (
                    <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
                      className={cn("group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm",
                        active ? "bg-brand-light text-brand-dark shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-brand)_22%,transparent)]" : "text-ink hover:bg-canvas")}>
                      {active && <span className="absolute inset-y-2 -start-3 w-1 rounded-e-full bg-brand" />}
                      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg transition-colors",
                        active ? "bg-gradient-to-br from-brand to-brand-dark text-white" : "bg-canvas text-muted ring-1 ring-line group-hover:bg-brand-light group-hover:text-brand group-hover:ring-transparent")}>
                        <Icon className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className={cn("block truncate", active && "font-semibold")}>{it.label}</span>
                        <span className={cn("block truncate text-[11px]", active ? "text-brand-dark/70" : "text-muted")}>{it.hint}</span>
                      </span>
                      {bs.length ? (
                        <span className="flex shrink-0 gap-1">
                          {bs.map((b, i) => (
                            <span key={i} data-testid={b.testid} title={b.title} className={cn("min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none tabular-nums", BADGE_TONE[b.tone ?? "brand"])}>{b.n}</span>
                          ))}
                        </span>
                      ) : (
                        <ChevronLeft className={cn("size-4 shrink-0", active ? "text-brand" : "text-muted opacity-0 group-hover:opacity-60")} />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-line p-3">
          {footerNote && <p className="mb-2 rounded-xl bg-canvas px-3 py-2 text-[11px] text-muted">{footerNote}</p>}
          {home && <Link href="/welcome" className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-canvas hover:text-ink"><Home className="size-4" /> الصفحة الرئيسية</Link>}
        </div>
      </aside>
      </>)}
    </>
  );
}
