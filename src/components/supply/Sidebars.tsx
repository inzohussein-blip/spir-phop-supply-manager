"use client";

import { Settings, LayoutDashboard, FileBarChart, CalendarSearch, Gauge, BarChart3, KanbanSquare } from "lucide-react";
import { getPrefs } from "@/lib/supply/prefs";
import { AppSidebar } from "@/components/local/AppSidebar";
import { linkedStations } from "@/components/local/LinkedStations";

const SHARED = "محطة محلية — تقرأ مبيعات «محطة البيع» ومشتريات «المشتريات والمخزن» على الجهاز نفسه.";

export function AccountsSidebar() {
  return <AppSidebar appName="الحسابات والإحصائيات" appTag="اللوحة · الحسابات · الإحصائيات" icon={FileBarChart} footerNote={SHARED} sections={[
    { title: "المحطة", items: [
      // The new green look's own pages (hidden in the classic look, which stays as it was).
      { href: "/accounts/dashboard", label: "لوحة التحكم", hint: "الشهر والأسبوع والتذكير والتحصيل", icon: Gauge, ui: "new" },
      { href: "/accounts/analytics", label: "التحليلات", hint: "الاتجاه والأجهزة والنشاط والأعلى", icon: BarChart3, ui: "new" },
      { href: "/accounts/tasks", label: "لوحة المهام", hint: "الطلبات والعروض وبلاغات الصيانة", icon: KanbanSquare, ui: "new" },
      { href: "/accounts", label: "اللوحة", hint: "اليوم والشهر وما يحتاج انتباهك", icon: LayoutDashboard, exact: true },
      { href: "/accounts/reports", label: "التقارير", hint: "المبيعات، المختبرات، الأجهزة، الديون، المندوبون، المخزون", icon: FileBarChart, also: ["/accounts/report", "/accounts/analysis", "/accounts/stats", "/accounts/labs", "/accounts/stock"] },
      { href: "/accounts/forecast", label: "التوقّع", hint: "من سيطلب قريباً وماذا", icon: CalendarSearch, show: () => getPrefs().forecast },
    ] },
    { title: "الإدارة", items: [{ href: "/accounts/settings", label: "الإعدادات", hint: "اللوحة والتقرير والإحصائيات والمظهر", icon: Settings }] },
    linkedStations("accounts"),
  ]} />;
}
