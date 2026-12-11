import type { StationPrefs } from "./prefs";

/** Pages of the sales station shown as tabs of one window: one menu entry each group. */
export interface StationTab { href: string; label: string; on?: (p: StationPrefs) => boolean; also?: string[] }
export interface TabGroup { id: "docs" | "labs" | "items"; tabs: StationTab[] }

export const TAB_GROUPS: TabGroup[] = [
  { id: "docs", tabs: [
    { href: "/station/sales", label: "الفواتير", also: ["/station/invoice"] },
    { href: "/station/quotes", label: "عروض الأسعار", on: (p) => p.quotes || p.repOrders, also: ["/station/quote/"] },
    { href: "/station/returns", label: "المرتجعات", on: (p) => p.returns },
    { href: "/station/trash", label: "سلة المحذوفات" },
  ] },
  { id: "labs", tabs: [
    { href: "/station/labs", label: "سجل الزبائن" },
    { href: "/station/debts", label: "الديون والتحصيل", on: (p) => p.credit, also: ["/station/statement"] },
  ] },
  { id: "items", tabs: [
    // Hidden unless the purchasing station shows it (its settings → الخصوصية).
    { href: "/station/items", label: "المنتجات والأسعار", on: (p) => p.stationItems },
    { href: "/station/devices", label: "الأقسام" },
    { href: "/station/pricing", label: "الأسعار الخاصة والعروض", on: (p) => p.labPrices || p.promos },
  ] },
];

const under = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
/** The tab a path belongs to (its own page, or a document opened from it). */
export function tabOf(path: string): { group: TabGroup; tab: StationTab } | null {
  for (const group of TAB_GROUPS) {
    for (const tab of group.tabs) if (under(path, tab.href) || tab.also?.some((a) => path.startsWith(a))) return { group, tab };
  }
  return null;
}
export const groupTabs = (id: TabGroup["id"]) => TAB_GROUPS.find((g) => g.id === id)!.tabs;
