"use client";

import { RefreshCw, LayoutDashboard, FileDown, Network, Smartphone, History, Settings, ArrowLeftRight, DatabaseBackup } from "lucide-react";
import { AppSidebar, type SideBadges, type SideSection } from "@/components/local/AppSidebar";
import { sameNameRecords } from "@/lib/local/fileSync";

const SECTIONS: SideSection[] = [
  { title: "المزامنة", items: [
    { href: "/sync", label: "نظرة عامة", hint: "هذا الحاسوب وحالة المزامنة", icon: LayoutDashboard, exact: true },
    { href: "/sync/file", label: "المزامنة بملف", hint: "تصدير ملف وإدخال ملف", icon: FileDown },
    { href: "/sync/auto", label: "المزامنة التلقائية", hint: "عبر الإنترنت أو الشبكة المحلية", icon: Network },
    { href: "/sync/phone", label: "مزامنة الموبايل", hint: "ربط مباشر بالموبايل برمز QR", icon: Smartphone },
    { href: "/sync/log", label: "سجل المزامنة", hint: "ما صُدّر وما أُدخل", icon: History },
    { href: "/sync/backup", label: "النسخ الاحتياطي", hint: "نسخة كاملة وجدولتها", icon: DatabaseBackup },
    { href: "/sync/move", label: "النقل إلى نسخة أخرى", hint: "النسخة المحلية أو عنوان جديد", icon: ArrowLeftRight },
  ] },
  { title: "الإدارة", items: [
    { href: "/sync/settings", label: "الإعدادات", hint: "الحماية واسم الحاسوب والمحطات المشتركة", icon: Settings },
  ] },
];

function badges(): SideBadges {
  const d = sameNameRecords();
  return { "/sync": { n: d.items.length + d.labs.length, tone: "warn" } };
}

export function SyncSidebar() {
  return <AppSidebar appName="محطة المزامنة" appTag="بين حواسيب الشركة" icon={RefreshCw} sections={SECTIONS} getBadges={badges}
    footerNote="تجمع بيانات المحطات (عدا ما تختاره للحاسوب وحده) بين حواسيب الشركة نفسها فقط." />;
}
