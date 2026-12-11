"use client";

import { Smartphone, Inbox, Users, Coins, Settings, MapPin, BarChart3 } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { cachedEvents, cachedOrders, getReps } from "@/lib/reps/store";

const SECTIONS: SideSection[] = [
  { title: "العمل", items: [
    { href: "/reps", label: "الطلبات", hint: "ما أرسله المندوبون من هواتفهم", icon: Inbox, exact: true },
    { href: "/reps/order", label: "طلب مندوب", hint: "أخذ طلب المختبر من الهاتف", icon: Smartphone },
    { href: "/reps/field", label: "الميدان", hint: "خطة الزيارات والتحصيل وبلاغات الأعطال", icon: MapPin },
    { href: "/reps/list", label: "المندوبون", hint: "البيانات والنسب والمختبرات والرموز", icon: Users },
    { href: "/reps/commissions", label: "العمولات", hint: "عمولة كل مندوب في الشهر", icon: Coins },
    { href: "/reps/performance", label: "الأداء", hint: "لوحة أداء المندوبين والأهداف", icon: BarChart3 },
  ] },
  { title: "الإدارة", items: [
    { href: "/reps/settings", label: "الإعدادات", hint: "طلب مندوب والعمولة والرمز والمظهر", icon: Settings },
  ] },
];

function badges(): SideBadges {
  return {
    "/reps": { n: cachedOrders().filter((o) => o.status === "new").length, tone: "warn", testid: "reps-new-badge" },
    "/reps/field": { n: cachedEvents().filter((e) => e.status === "new" && e.kind !== "visit").length, tone: "warn", testid: "reps-field-badge" },
    "/reps/list": { n: getReps().filter((r) => r.active).length },
  };
}

export function RepsSidebar() {
  return <AppSidebar appName="محطة المندوب" appTag="المندوبون · العمولات · الطلبات" icon={Smartphone} sections={SECTIONS} getBadges={badges}
    footerNote="المندوبون وعمولاتهم على هذا الجهاز (وتتزامن مع حواسيب الشركة). طلباتهم تصل للشركة المربوطة بقاعدة بياناتها الخاصة." />;
}
