import {
  LayoutDashboard,
  ShoppingCart,
  ReceiptText,
  Building2,
  Boxes,
  Cpu,
  FileBarChart,
  FileSignature,
  UsersRound,
  Settings,
  ShieldCheck,
  Wallet,
  Trash2,
  Undo2,
  BadgePercent,
  FileText,
  CalendarDays,
  LineChart,
  PackagePlus,
  ClipboardCheck,
  ShoppingBasket,
  Wrench,
  TrendingUp,
  Smartphone,
  Banknote,
  Receipt,
  Scale,
  Coins,
  Truck,
  CalendarRange,
  PackageOpen,
  IdCard,
  BadgeCheck,
  ChartNoAxesCombined,
  Calculator,
  FileUp,
  History,
  Link2,
  ClipboardList,
  type LucideIcon,
  ScanSearch,
} from "lucide-react";

export type Role = "admin" | "sales" | "accountant" | "rep";
export const ALL_ROLES: Role[] = ["admin", "sales", "accountant", "rep"];
export const ROLE_LABEL: Record<Role, string> = { admin: "مدير", sales: "مبيعات", accountant: "محاسب", rep: "مندوب" };
/** The «مندوب» role opens only the pages that name it — nothing else of the company's data. */
export const REP_HOME = "/rep";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  // Roles allowed to see/use this item; omitted = all roles.
  roles?: Role[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const SALES = ["admin", "sales"] as Role[];
const FIN = ["admin", "accountant"] as Role[];

// Grouped like the local stations (محطة البيع، الحسابات والإحصائيات، المشتريات والمخزن،
// الأقسام والصيانة، المندوب), so a company moving to the full panel finds everything where it was.
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "محطة البيع",
    items: [
      { href: "/pos", label: "البيع المباشر", icon: ShoppingCart, roles: SALES },
      { href: "/sales", label: "سجل المبيعات", icon: ReceiptText },
      { href: "/quotes", label: "عروض الأسعار", icon: FileText, roles: SALES },
      { href: "/returns", label: "المرتجعات", icon: Undo2 },
      { href: "/trash", label: "سلة المحذوفات", icon: Trash2, roles: ["admin"] },
      { href: "/authorizations", label: "كتب التخويل", icon: FileSignature, roles: SALES },
      { href: "/labs", label: "الزبائن", icon: Building2 },
      { href: "/debts", label: "الديون والتحصيل", icon: Wallet },
      { href: "/deliveries", label: "مكتب التوصيل", icon: PackageOpen, roles: SALES },
      { href: "/pricing", label: "الأسعار الخاصة والعروض", icon: BadgePercent, roles: SALES },
    ],
  },
  {
    label: "الحسابات والإحصائيات",
    items: [
      { href: "/today", label: "اللوحة العامة", icon: CalendarDays },
      { href: "/calendar", label: "التقويم", icon: CalendarRange, roles: ["admin", "sales", "accountant"] },
      { href: "/reports", label: "كشف الحسابات", icon: FileBarChart, roles: FIN },
      { href: "/analysis", label: "التقارير المتقدمة", icon: LineChart, roles: FIN },
      { href: "/insights", label: "التحليلات", icon: ChartNoAxesCombined, roles: FIN },
      { href: "/cashbox", label: "الصندوق اليومي", icon: Banknote, roles: FIN },
      { href: "/expenses", label: "المصروفات", icon: Receipt, roles: FIN },
      { href: "/profit", label: "الأرباح والخسائر", icon: Scale, roles: FIN },
      { href: "/", label: "الإحصائيات", icon: LayoutDashboard },
      { href: "/forecast", label: "توقّع الحاجة", icon: TrendingUp, roles: SALES },
    ],
  },
  {
    label: "المشتريات والمخزن",
    items: [
      { href: "/inventory", label: "المخزن والمنتجات", icon: Boxes, roles: SALES },
      { href: "/receiving", label: "الاستلام والدفعات", icon: PackagePlus, roles: SALES },
      { href: "/lots", label: "تتبّع اللوت", icon: ScanSearch, roles: SALES },
      { href: "/stocktake", label: "الجرد", icon: ClipboardCheck, roles: SALES },
      { href: "/reorder", label: "اقتراح الشراء", icon: ShoppingBasket, roles: SALES },
      { href: "/purchase-orders", label: "أوامر الشراء", icon: ClipboardList, roles: SALES },
      { href: "/suppliers", label: "المورّدون", icon: Truck, roles: ["admin", "sales", "accountant"] },
      { href: "/stock-value", label: "تقييم المخزون", icon: Coins, roles: FIN },
      { href: "/import", label: "الاستيراد من Excel", icon: FileUp, roles: SALES },
    ],
  },
  {
    label: "الأقسام والصيانة",
    items: [
      { href: "/devices", label: "الأقسام", icon: Cpu, roles: SALES },
      { href: "/service", label: "الصيانة والأعطال", icon: Wrench, roles: SALES },
    ],
  },
  {
    label: "المندوب",
    items: [
      { href: "/rep", label: "طلب مندوب", icon: Smartphone, roles: [...SALES, "rep"] },
    ],
  },
  {
    label: "الإدارة",
    items: [
      { href: "/users", label: "المستخدمون", icon: UsersRound, roles: ["admin"] },
      { href: "/staff", label: "الموظفون والمناوبات", icon: IdCard, roles: ["admin"] },
      { href: "/approvals", label: "الموافقات", icon: BadgeCheck, roles: ["admin", "sales", "accountant"] },
      { href: "/tools", label: "أدوات وحاسبات", icon: Calculator, roles: ["admin", "sales", "accountant"] },
      { href: "/audit", label: "سجل التدقيق", icon: ShieldCheck, roles: ["admin"] },
      { href: "/history", label: "سجل التعديلات", icon: History, roles: ["admin"] },
      { href: "/stations-link", label: "ربط المحطات", icon: Link2, roles: ["admin"] },
      { href: "/settings", label: "الإعدادات", icon: Settings, roles: ["admin"] },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/** Items visible to a given role (undefined roles = allowed, except for a rep: only what names it). */
export function navForRole(role: string): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    label: g.label,
    items: g.items.filter((it) => (it.roles ? it.roles.includes(role as Role) : role !== "rep")),
  })).filter((g) => g.items.length > 0);
}
