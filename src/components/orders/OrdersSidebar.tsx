"use client";

import { ShoppingBag, PackagePlus, Globe, Truck, Calculator, Link2, BarChart3, Settings, Plane } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { getOrders, ordersSummary } from "@/lib/orders/store";

const SECTIONS: SideSection[] = [
  { title: "العمل اليومي", items: [
    { href: "/orders", label: "الطلبات", hint: "كل الطلبات ومراحلها", icon: ShoppingBag, exact: true, also: ["/orders/view"] },
    { href: "/orders/new", label: "طلب جديد", hint: "من المخزن أو من مورّد أو سلة برابط", icon: PackagePlus },
    { href: "/orders/buy", label: "الشراء من المورّدين", hint: "ما يجب طلبه من المواقع، وتتبّع الشحنات", icon: Plane },
    { href: "/orders/delivery", label: "التوصيل والتحصيل", hint: "شركات التوصيل والمبالغ عندها", icon: Truck },
  ] },
  { title: "الأدوات", items: [
    { href: "/orders/calculator", label: "حاسبة السعر", hint: "من سعر الموقع إلى سعر البيع بالدينار", icon: Calculator },
    { href: "/orders/platforms", label: "المورّدون وأسعار الصرف", hint: "أمازون، شي إن، علي بابا… والعملات", icon: Globe },
    { href: "/orders/shop", label: "صفحة الطلب للزبائن", hint: "رابط يرسل منه الزبون طلبه", icon: Link2 },
    { href: "/orders/report", label: "تقرير الطلبات", hint: "المبيعات والأرباح حسب المورّد والقناة", icon: BarChart3 },
  ] },
  { title: "الإدارة", items: [
    { href: "/orders/settings", label: "الإعدادات", hint: "الهامش والعربون والتوصيل والمظهر", icon: Settings },
  ] },
];

function badges(): SideBadges {
  const s = ordersSummary(getOrders());
  return {
    "/orders": { n: s.count.new, tone: "warn", testid: "orders-new-badge", title: "طلبات جديدة" },
    "/orders/buy": { n: s.toBuy, tone: "info", testid: "orders-buy-badge", title: "بانتظار الطلب من المورّد" },
    "/orders/delivery": { n: s.count.out, tone: "brand" },
  };
}

export function OrdersSidebar() {
  return <AppSidebar appName="الطلبات أونلاين" appTag="الطلبات · المورّدون · التوصيل" icon={ShoppingBag} sections={SECTIONS} getBadges={badges}
    footerNote="الطلبات على هذا الجهاز وتتزامن مع حواسيب الشركة. ما يصل من المورّدين يدخل المخزن، وما يخرج للتوصيل يصير فاتورة في محطة البيع." />;
}
