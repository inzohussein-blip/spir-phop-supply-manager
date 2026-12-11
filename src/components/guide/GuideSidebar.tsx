"use client";

import { Cpu, Library, FilePlus2, Images, Settings, BookOpen, Wrench } from "lucide-react";
import { getPrefs } from "@/lib/supply/prefs";
import { serviceAlerts } from "@/lib/supply/service";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { getDevices } from "@/lib/guide/store";
import { linkedStations } from "@/components/local/LinkedStations";

const SECTIONS: SideSection[] = [
  { title: "الدليل", items: [
    { href: "/guide", label: "مكتبة الأقسام", hint: "المنتجات والاستعمال والفحوص", icon: Library, exact: true },
    { href: "/guide/edit", label: "إضافة قسم", hint: "بطاقة قسم جديدة", icon: FilePlus2 },
    { href: "/guide/media", label: "مكتبة الصور", hint: "صور الأقسام والمنتجات", icon: Images },
  ] },
  { title: "عند الزبائن", items: [
    { href: "/guide/service", label: "الصيانة والأعطال", hint: "الأقسام المنصوبة والضمان والبلاغات", icon: Wrench, show: () => getPrefs().service },
  ] },
  { title: "الإدارة", items: [
    { href: "/guide/manual", label: "طباعة الدليل", hint: "كتاب كامل مع فهرس", icon: BookOpen },
    { href: "/guide/settings", label: "الإعدادات", hint: "الترويسة والسلامة والنسخ", icon: Settings },
  ] },
  linkedStations("guide"),
];

const badges = (): SideBadges => {
  const p = getPrefs();
  const a = p.service ? serviceAlerts(p.serviceWarnDays) : null;
  return { "/guide": { n: getDevices().length }, "/guide/service": { n: a ? a.due.length + a.open.length : 0, tone: "warn" } };
};

export function GuideSidebar() {
  return <AppSidebar appName="الأقسام والصيانة" appTag="الدليل · الصيانة · الأعطال" icon={Cpu} sections={SECTIONS} getBadges={badges}
    footerNote="منتجات كل قسم تُقرأ من محطة البيع على هذا الجهاز بأسعارها ورصيدها." />;
}
