import { Store, Boxes, Cpu, BarChart3, PackagePlus } from "lucide-react";
import type { SideSection } from "@/components/local/AppSidebar";

/**
 * «المحطات المرتبطة»: the sales, purchasing & stock, devices & maintenance and accounts stations work
 * on the same data on this device (one stock, one list of devices and labs) — each one's menu leads
 * to the others. `self` is the station the menu belongs to (left out).
 */
export function linkedStations(self: "station" | "store" | "guide" | "accounts"): SideSection {
  const all = [
    { id: "station", href: "/station", label: "محطة البيع", hint: "البيع والزبائن والديون", icon: Store },
    { id: "station", href: "/station/receive", label: "استلام بضاعة", hint: "من المورّد إلى المخزن المشترك", icon: PackagePlus },
    { id: "store", href: "/store/inventory", label: "المشتريات والمخزن", hint: "الكميات والدفعات والموردون", icon: Boxes },
    { id: "guide", href: "/guide", label: "دليل المنتجات", hint: "بطاقات الأقسام ومنتجاتها وطريقة استعمالها", icon: Cpu },
    { id: "accounts", href: "/accounts", label: "الحسابات والإحصائيات", hint: "الأرباح والتقارير والتوقع", icon: BarChart3 },
  ];
  return { title: "المحطات المرتبطة", items: all.filter((s) => s.id !== self && !(self === "store" && s.href === "/station/receive")).map(({ id: _id, ...x }) => { void _id; return x; }) };
}
