"use client";

import { Cpu, Library, FilePlus2, Images, Settings, BookOpen } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { getDevices } from "@/lib/guide/store";
import { linkedStations } from "@/components/local/LinkedStations";

const SECTIONS: SideSection[] = [
  { title: "الدليل", items: [
    { href: "/guide", label: "مكتبة الأقسام", hint: "المنتجات وطريقة الاستعمال", icon: Library, exact: true },
    { href: "/guide/edit", label: "إضافة قسم", hint: "بطاقة قسم جديدة", icon: FilePlus2 },
    { href: "/guide/media", label: "مكتبة الصور", hint: "صور الأقسام والمنتجات", icon: Images },
  ] },
  { title: "الإدارة", items: [
    { href: "/guide/manual", label: "طباعة الدليل", hint: "كتاب كامل مع فهرس", icon: BookOpen },
    { href: "/guide/settings", label: "الإعدادات", hint: "الترويسة والسلامة والنسخ", icon: Settings },
  ] },
  linkedStations("guide"),
];

const badges = (): SideBadges => ({ "/guide": { n: getDevices().length } });

export function GuideSidebar() {
  return <AppSidebar appName="دليل المنتجات" appTag="الأقسام · المنتجات · الصور" icon={Cpu} sections={SECTIONS} getBadges={badges}
    footerNote="منتجات كل قسم تُقرأ من محطة البيع على هذا الجهاز بأسعارها ورصيدها." />;
}
