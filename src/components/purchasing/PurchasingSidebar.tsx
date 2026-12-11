"use client";

import { ShoppingCart, Truck, Settings, FileBarChart, ClipboardCheck, ScanSearch, ShoppingBasket } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { linkedStations } from "@/components/local/LinkedStations";
import { getPrefs } from "@/lib/supply/prefs";
import { getItems, lowStock } from "@/lib/supply/store";

const SECTIONS: SideSection[] = [
  { title: "العمل اليومي", items: [
    { href: "/store", label: "المشتريات والمخزن والأسعار", hint: "الشراء، المنتجات وأسعارها، الكميات والدفعات", icon: ShoppingCart, exact: true, also: ["/store/inventory"] },
    { href: "/store/suppliers", label: "الموردون", hint: "الأسماء والهواتف", icon: Truck },
  ] },
  { title: "المخزن", items: [
    { href: "/store/stocktake", label: "الجرد", hint: "العدّ الفعلي والفروقات", icon: ClipboardCheck, show: () => getPrefs().stocktake },
    { href: "/store/lots", label: "تتبّع اللوت", hint: "من أين جاءت الدفعة وإلى أين ذهبت", icon: ScanSearch, show: () => getPrefs().lots },
    { href: "/store/reorder", label: "اقتراح الشراء", hint: "طلبات الشراء من النواقص", icon: ShoppingBasket, show: () => getPrefs().reorder },
  ] },
  { title: "المتابعة", items: [
    { href: "/store/report", label: "التقارير (شهري/سنوي)", hint: "المصروف حسب الفترة", icon: FileBarChart },
  ] },
  { title: "الإدارة", items: [
    { href: "/store/settings", label: "الإعدادات والنسخ الاحتياطي", hint: "الترويسة والخيارات والنسخ", icon: Settings },
  ] },
  linkedStations("store"),
];

const badges = (): SideBadges => ({ "/store": { n: getItems().filter(lowStock).length, tone: "warn" } });

export function PurchasingSidebar() {
  return <AppSidebar appName="المشتريات والمخزن" appTag="الموردون · المخزن · الجرد" icon={ShoppingCart} sections={SECTIONS} getBadges={badges}
    footerNote="المخزن مشترك مع محطة البيع: ما يُشترى يدخله بكلفته فوراً (بالقسم والمنتج)، وما يُباع يُخصم منه." />;
}
