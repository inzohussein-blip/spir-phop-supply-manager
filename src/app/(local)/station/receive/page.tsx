"use client";

import { useState } from "react";
import Link from "next/link";
import { PackagePlus } from "lucide-react";
import { PurchaseForm } from "@/components/purchasing/PurchaseForm";

/** «استلام بضاعة» in the sales station: what arrives from a supplier, entered the way the purchasing
 *  station enters it — saved as a purchase there, and into the stock the two stations share. */
export default function StationReceivePage() {
  const [msg, setMsg] = useState("");
  return (
    <div data-testid="station-receive">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold"><PackagePlus className="size-6" /> استلام بضاعة</h1>
        <p className="mt-1 text-sm text-muted">المورّد ثم الجهاز والمادة والعدد والإكسباير واللوت والسعر — تُحفظ في «المشتريات والمخزن» وتدخل المخزن فوراً فتظهر في البيع.</p>
      </div>
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
        <PurchaseForm accent="brand" onSaved={setMsg} />
      </div>
      {msg && <p className="mt-3 text-sm text-brand-dark" role="status" data-testid="receive-msg">{msg} <Link href="/store" className="underline">عرض المشتريات</Link></p>}
    </div>
  );
}
