"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Store, ShoppingCart, ReceiptText, Building2, HandCoins, Tags, FileText, Plus, Settings, Home,
  Menu, X, ChevronLeft, Lock, ScrollText, PackagePlus, type LucideIcon,
} from "lucide-react";
import { useSideCollapsed, SideCollapseButton, SideReopenButton } from "@/components/local/SideCollapse";
import { getItems, getSales, getSettings, requestPersistentStorage, lowStock, reconcileStock, purgeExpiredTrash } from "@/lib/supply/store";
import { getPrefs, type StationPrefs } from "@/lib/supply/prefs";
import { overdueInvoices } from "@/lib/supply/finance";
import { getQuotes, quoteState } from "@/lib/supply/quotes";
import { KV_REMOTE_EVENT } from "@/lib/local/kv";
import { getPages, addPage, type StationPage } from "@/lib/supply/prefs";
import { todayYmd } from "@/lib/local/util";
import { tabOf, groupTabs, type TabGroup } from "@/lib/supply/stationTabs";
import { can, currentUser, lockOn, permForPath, signOut, STAFF_EVENT } from "@/lib/supply/staff";
import { money } from "@/lib/utils";
import { setShellNav } from "@/lib/local/ui";
import { cn } from "@/lib/utils";

interface NavItem { href: string; label: string; hint: string; icon: LucideIcon; also?: string[]; on?: (p: StationPrefs) => boolean; group?: TabGroup["id"]; off?: { when: (p: StationPrefs) => boolean; label: string; hint: string } }

// Pages that share a window are one entry each (their tabs: lib/supply/stationTabs). Stock, service,
// the forecast and the activity log live in «المشتريات والمخزن»، «الأجهزة والصيانة»،
// «الحسابات والإحصائيات» and the settings.
const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "العمل اليومي",
    items: [
      { href: "/station", label: "البيع المباشر", hint: "لوحة الطلب والفاتورة", icon: ShoppingCart },
      { href: "/station/sales", label: "المستندات", hint: "الفواتير والعروض والمرتجعات والمحذوفة", icon: ReceiptText, group: "docs" },
      { href: "/station/letters", label: "كتب التخويل", hint: "نقل المواد واستلامها", icon: ScrollText, on: (p) => p.letters },
      { href: "/station/labs", label: "المختبرات والديون", hint: "السجل والأرصدة والتحصيل", icon: Building2, group: "labs" },
      { href: "/station/receipts", label: "سندات القبض", hint: "قبض جزء من المبلغ أو كله", icon: HandCoins, also: ["/station/receipt/"] },
      { href: "/station/receive", label: "استلام بضاعة", hint: "من المورّد إلى المخزن المشترك", icon: PackagePlus },
    ],
  },
  {
    title: "الإدارة",
    items: [
      { href: "/station/items", label: "المواد والأسعار", hint: "مع المخزن: الأسعار والكميات والدفعات", icon: Tags, group: "items",
        // «المواد والأسعار» hidden (the purchasing station's privacy setting): the window keeps its devices and special prices.
        off: { when: (p) => !p.stationItems, label: "الأجهزة والعروض", hint: "الأجهزة والأسعار الخاصة والعروض" } },
      { href: "/station/settings", label: "الإعدادات", hint: "الميزات والفاتورة والطباعة والنسخ والسجل", icon: Settings },
    ],
  },
];

function NavLink({
  href, label, hint, icon: Icon, active, badge, badgeTone = "brand",
}: NavItem & { active: boolean; badge?: number; badgeTone?: "brand" | "warn" }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "ui-side-link group relative flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm",
        active
          ? "bg-brand-light text-brand-dark shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-brand)_22%,transparent)]"
          : "text-ink hover:bg-canvas"
      )}
    >
      {active && <span className="absolute inset-y-2 -start-3 w-1 rounded-e-full bg-brand" />}
      <span
        className={cn(
          "ui-side-tile grid size-9 shrink-0 place-items-center rounded-lg transition-colors",
          active
            ? "bg-gradient-to-br from-brand to-brand-dark text-white shadow-[0_4px_10px_-2px_color-mix(in_oklab,var(--color-brand)_55%,transparent)]"
            : "bg-canvas text-muted ring-1 ring-line group-hover:bg-brand-light group-hover:text-brand group-hover:ring-transparent"
        )}
      >
        <Icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.9} />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className={cn("block truncate", active && "font-semibold")}>{label}</span>
        <span className={cn("ui-side-hint block truncate text-[11px]", active ? "text-brand-dark/70" : "text-muted")}>{hint}</span>
      </span>
      {badge ? (
        <span
          className={cn(
            "min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold leading-none tabular-nums",
            badgeTone === "warn" ? "bg-amber-500 text-white" : "bg-brand text-white"
          )}
        >
          {badge}
        </span>
      ) : (
        <ChevronLeft className={cn("ui-side-chev size-4 shrink-0 transition-all", active ? "text-brand opacity-100" : "text-muted opacity-0 group-hover:-translate-x-0.5 group-hover:opacity-60")} />
      )}
    </Link>
  );
}

/** The sales station's side menu — the lab station's menu, for a supply company. */
export function StationSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [pages, setPages] = useState<StationPage[]>([]);
  const [today, setToday] = useState({ count: 0, total: 0, date: "" });
  const [stockAlerts, setStockAlerts] = useState(0);
  const [prefs, setPrefs] = useState<StationPrefs | null>(null);
  const [lateN, setLateN] = useState(0);
  const [quotesN, setQuotesN] = useState(0);
  const [user, setUser] = useState<{ name: string } | null>(null);
  const [permTick, setPermTick] = useState(0);
  const [open, setOpen] = useState(false); // mobile drawer

  const [logo, setLogo] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- this device's data (browser storage, address bar, media) is read once the page is on screen, never while rendering on the server
    setPages(getPages());
    // Read in the browser: a page saved for offline use must not show the day it was saved.
    const ymd = todayYmd();
    const mine = getSales().filter((s) => s.status === "done" && s.sale_date === ymd);
    setToday({
      count: mine.length,
      total: mine.reduce((a, s) => a + s.net_total, 0),
      date: new Date().toLocaleDateString("ar-IQ-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }),
    });
    setStockAlerts(getItems().filter(lowStock).length);
    setLogo(getSettings().logo || "");
    const p = getPrefs();
    setPrefs(p);
    // Invoices kept in the trash longer than Settings allows are deleted for good.
    purgeExpiredTrash();
    setLateN(p.credit ? overdueInvoices(ymd).length : 0);
    setQuotesN(p.quotes || p.repOrders ? getQuotes().filter((q) => quoteState(q, ymd) === "open" && (p.quotes || q.origin === "rep")).length : 0);
    setOpen(false);
  }, [pathname]);

  // Who is signed in (staff sign-in), and the pages their permissions open.
  useEffect(() => {
    const load = () => { setUser(currentUser()); setPermTick((n) => n + 1); };
    load();
    window.addEventListener(STAFF_EVENT, load);
    return () => window.removeEventListener(STAFF_EVENT, load);
  }, []);

  // Keep station data from being auto-evicted by the browser.
  useEffect(() => { void requestPersistentStorage(); }, []);

  // Stock balances follow the movement history (see reconcileStock): on open, and each time
  // records arrive from the company's other devices.
  useEffect(() => {
    reconcileStock();
    const onRemote = () => { if (reconcileStock()) setStockAlerts(getItems().filter(lowStock).length); };
    window.addEventListener(KV_REMOTE_EVENT, onRemote);
    return () => window.removeEventListener(KV_REMOTE_EVENT, onRemote);
  }, []);

  // Esc closes the mobile drawer.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function newPage() {
    const title = window.prompt("اسم الواجهة الجديدة:");
    if (!title || !title.trim()) return;
    const p = addPage(title);
    setPages(getPages());
    router.push(`/station/page/${p.id}`);
  }

  const [collapsed, setCollapsed] = useSideCollapsed();

  const isActive = (it: NavItem) =>
    it.group ? tabOf(pathname)?.group.id === it.group : it.href === "/station" ? pathname === "/station" : pathname.startsWith(it.href) || !!it.also?.some((a) => pathname.startsWith(a));
  // A window of tabs opens on its first tab that is switched on and allowed.
  const target = (it: NavItem) => (it.group ? groupTabs(it.group).find((t) => (!t.on || !prefs || t.on(prefs)) && allowed(t.href))?.href : allowed(it.href) ? it.href : undefined);

  const labelOf = (it: NavItem) => (it.off && prefs && it.off.when(prefs) ? it.off : it);
  const current = tabOf(pathname)?.tab.label ?? SECTIONS.flatMap((s) => s.items).find((it) => isActive(it))?.label
    ?? pages.find((p) => pathname === `/station/page/${p.id}`)?.title
    ?? "محطة البيع";

  const badgeOf = (it: NavItem) =>
    it.group === "docs" ? today.count + quotesN : it.group === "labs" ? lateN : undefined;
  const allowed = (href: string) => { void permTick; const need = permForPath(href); return !need || can(need); };

  // The new look's top bar searches this menu and lists its numbers as alerts.
  const shown = SECTIONS.flatMap((s) => s.items).filter((it) => (!it.on || !prefs || it.on(prefs)) && target(it));
  const shellKey = shown.map((it) => `${target(it)}:${badgeOf(it) ?? 0}`).join("|") + pages.map((p) => p.id).join();
  useEffect(() => {
    setShellNav({ app: "محطة البيع", links: [
      ...shown.map((it) => ({ href: target(it)!, label: labelOf(it).label, hint: labelOf(it).hint, icon: it.icon, n: badgeOf(it) ?? 0 })),
      ...pages.map((p) => ({ href: `/station/page/${p.id}`, label: p.title, hint: "واجهة مخصّصة", icon: FileText })),
    ] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shellKey sums up what is shown
  }, [shellKey]);

  return (
    <>
      {/* Mobile top bar */}
      <div className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur md:hidden">
        <button
          onClick={() => setOpen(true)}
          aria-label="فتح القائمة"
          className="grid size-10 place-items-center rounded-xl border border-line bg-surface hover:bg-canvas"
        >
          <Menu className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{current}</div>
          <div className="text-[11px] text-muted">محطة البيع</div>
        </div>
        <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-dark text-white">
          <Store className="size-[18px]" />
        </span>
      </div>

      {/* Mobile backdrop */}
      <div
        onClick={() => setOpen(false)}
        className={cn(
          "no-print fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] transition-opacity md:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0"
        )}
      />

      {collapsed && <SideReopenButton onClick={() => setCollapsed(false)} />}
      <aside
        className={cn(
          "ui-side no-print fixed inset-y-0 start-0 z-50 flex h-screen w-72 shrink-0 flex-col border-e border-line bg-surface shadow-[var(--shadow-pop)] transition-transform duration-200",
          "md:sticky md:top-0 md:z-auto md:translate-x-0 md:shadow-none",
          open ? "translate-x-0" : "translate-x-full",
          collapsed && "md:hidden"
        )}
      >
        {/* Brand header */}
        <div className="relative px-4 pb-4 pt-5">
          <div className="flex items-center gap-3">
            {logo ? (
              // The company's logo (Settings → «الشركة») at the top of the menu.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" data-testid="side-logo" className="size-11 shrink-0 rounded-2xl border border-line bg-white object-contain p-1 shadow-[0_6px_16px_-4px_color-mix(in_oklab,var(--color-brand)_45%,transparent)]" />
            ) : (
              <span className="relative grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-[0_6px_16px_-4px_color-mix(in_oklab,var(--color-brand)_60%,transparent)]">
                <Store className="size-[22px]" />
              </span>
            )}
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[15px] font-bold">محطة البيع</div>
              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-brand-light px-2 py-0.5 text-[10px] font-medium text-brand-dark">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-brand opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-brand" />
                </span>
                تعمل بدون إنترنت
              </div>
            </div>
            <SideCollapseButton onClick={() => setCollapsed(true)} />
            <button
              onClick={() => setOpen(false)}
              aria-label="إغلاق القائمة"
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink md:hidden"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-3">
          {SECTIONS.map((sec) => (
            <div key={sec.title}>
              <div className="ui-side-title mb-1.5 flex items-center gap-2 px-2.5 text-[11px] font-semibold text-muted">
                {sec.title}
                <span className="h-px flex-1 bg-line" />
              </div>
              <div className="flex flex-col gap-1">
                {sec.items.filter((it) => (!it.on || !prefs || it.on(prefs)) && target(it)).map((it) => (
                  <NavLink
                    key={it.href}
                    href={target(it)!}
                    label={labelOf(it).label}
                    hint={labelOf(it).hint}
                    icon={it.icon}
                    active={isActive(it)}
                    badge={badgeOf(it)}
                    badgeTone={it.group === "labs" ? "warn" : "brand"}
                  />
                ))}
              </div>
            </div>
          ))}

          <div>
            <div className="mb-1.5 flex items-center gap-2 px-2.5 text-[11px] font-semibold text-muted">
              واجهات مخصّصة
              <span className="h-px flex-1 bg-line" />
            </div>
            <div className="flex flex-col gap-1">
              {pages.map((p) => (
                <NavLink
                  key={p.id}
                  href={`/station/page/${p.id}`}
                  label={p.title}
                  hint="واجهة مخصّصة"
                  icon={FileText}
                  active={pathname === `/station/page/${p.id}`}
                />
              ))}
              <button
                onClick={newPage}
                className="flex items-center gap-3 rounded-xl border border-dashed border-line px-2.5 py-2 text-sm text-muted hover:border-brand hover:bg-brand-light/50 hover:text-brand-dark"
              >
                <span className="grid size-9 place-items-center rounded-lg bg-canvas">
                  <Plus className="size-[18px]" />
                </span>
                إضافة واجهة
              </button>
            </div>
          </div>
        </nav>

        {/* Footer */}
        <div className="border-t border-line p-3">
          <div className="mb-2 rounded-xl bg-canvas px-3 py-2 text-[11px] text-muted" data-testid="station-today">
            <div className="font-medium text-ink">{today.date}</div>
            <div>
              اليوم: <b className="tabular-nums text-brand-dark">{today.count}</b> فاتورة
              {today.total > 0 && <> · <b className="tabular-nums text-brand-dark">{money(today.total)}</b></>}
              {stockAlerts > 0 && <> · <b className="tabular-nums text-amber-600">{stockAlerts}</b> تنبيه مخزن</>}
            </div>
          </div>
          {user && lockOn() && (
            <button onClick={signOut} data-testid="staff-signout" className="mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-canvas hover:text-ink">
              <Lock className="size-4" /> <span className="flex-1 text-start">{user.name}</span> <span className="text-[11px]">قفل</span>
            </button>
          )}
          <Link
            href="/welcome"
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted hover:bg-canvas hover:text-ink"
          >
            <Home className="size-4" /> الصفحة الرئيسية
          </Link>
        </div>
      </aside>
    </>
  );
}
