"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { EyeOff } from "lucide-react";
import { getPrefs } from "@/lib/supply/prefs";
import { tabOf } from "@/lib/supply/stationTabs";

/**
 * «المنتجات والأسعار» (the items with their costs, prices and quantities) is hidden from the sales station
 * unless the purchasing station shows it (its settings → الخصوصية): the prices stay with the store.
 */
export function ItemsGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [shown, setShown] = useState<boolean | null>(null);
  // This device's settings, read once the page is on screen.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setShown(getPrefs().stationItems); }, [path]);
  const t = tabOf(path)?.tab;
  if (t?.href !== "/station/items" || shown !== false) return <>{children}</>;
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-[var(--shadow-card)]" data-testid="items-hidden">
      <EyeOff className="mx-auto mb-2 size-8 text-muted" />
      <div className="font-bold">«المنتجات والأسعار» مخفية في محطة البيع</div>
      <p className="mt-1 text-sm text-muted">لخصوصية الأسعار تُدار المنتجات من محطة المشتريات والمخزن. يمكن إظهارها هنا من إعدادات المشتريات ← الخصوصية.</p>
      <Link href="/store/inventory" className="mt-4 inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">فتح المشتريات والمخزن</Link>
    </div>
  );
}
