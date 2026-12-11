"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader, StatTile } from "@/components/ui/primitives";
import { LabsTable } from "@/components/labs/LabsTable";
import { deleteLab, getSales, getSettings, labRows, saleRef, saveLab, setLabActive } from "@/lib/supply/store";
import { useLocal } from "@/lib/supply/useLocal";
import { money } from "@/lib/utils";
import { Archive, Building2, CheckCircle2, CircleOff, Plus, ReceiptText, Wrench } from "lucide-react";
import { getPrefs } from "@/lib/supply/prefs";
import { getUnits } from "@/lib/supply/service";

const api = { save: saveLab, setActive: setLabActive, remove: deleteLab };

/** «سجل المختبرات»: the labs directory, and one lab's full purchase history. */
export default function StationLabs() {
  const [labs, reload] = useLocal(labRows);
  const [open, setOpen] = useState("");
  // ?open=<lab id> (from the order board) — read once mounted.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpen(new URLSearchParams(window.location.search).get("open") ?? ""), []);

  const history = useMemo(() => {
    if (!open) return null;
    const mine = getSales().filter((s) => s.lab_id === open).sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.created_at - a.created_at);
    const done = mine.filter((s) => s.status === "done");
    const byItem = new Map<string, { qty: number; total: number }>();
    for (const s of done) for (const l of s.lines) {
      const cur = byItem.get(l.item_name) ?? { qty: 0, total: 0 };
      byItem.set(l.item_name, { qty: cur.qty + l.qty, total: cur.total + l.line_total });
    }
    return {
      mine,
      net: done.reduce((a, s) => a + s.net_total, 0),
      free: done.reduce((a, s) => a + s.free_value, 0),
      top: [...byItem].sort((a, b) => b[1].qty - a[1].qty).slice(0, 6),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, labs]);

  if (!labs) return null;
  const active = labs.filter((l) => l.is_active).length;
  const lab = labs.find((l) => l.id === open);

  return (
    <div>
      <PageHeader title="سجل المختبرات" subtitle="أسماء المختبرات وعناوينها وهواتفها وحالتها — واختر مختبراً لعرض سجل مشترياته كاملاً" />
      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <StatTile label="كل المختبرات" value={labs.length} icon={<Building2 className="size-5" />} tone="neutral" />
        <StatTile label="المختبرات الفعّالة" value={active} icon={<CheckCircle2 className="size-5" />} />
        <StatTile label="غير النشطة" value={labs.length - active} icon={<CircleOff className="size-5" />} tone="warn" />
      </div>

      {/* One lab's record */}
      <div className="mb-5 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="lab-record">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Archive className="size-4 text-brand" />
          <span className="text-sm font-bold">سجل المشتريات</span>
          <select value={open} onChange={(e) => setOpen(e.target.value)} aria-label="المختبر" className="ms-auto min-w-56 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-brand">
            <option value="">اختر مختبراً…</option>
            {labs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          {lab && getPrefs().service && (
            <Link href={`/guide/service?lab=${lab.id}`} data-testid="lab-units" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-canvas">
              <Wrench className="size-4" /> أجهزته ({getUnits().filter((u) => u.lab_id === lab.id).length})
            </Link>
          )}
          {lab && (
            <Link href={`/station?lab=${lab.id}`} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark">
              <Plus className="size-4" /> فاتورة جديدة له
            </Link>
          )}
        </div>
        {!lab || !history ? (
          <p className="py-3 text-center text-sm text-muted">اختر مختبراً لعرض فواتيره وأكثر المواد التي يشتريها.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap gap-2 text-xs">
                {lab.phone && <span className="rounded-full bg-canvas px-2.5 py-1" dir="ltr">{lab.phone}</span>}
                {lab.city && <span className="rounded-full bg-canvas px-2.5 py-1">{lab.city}</span>}
                <span className="rounded-full bg-canvas px-2.5 py-1">الفواتير: <b className="tabular-nums">{history.mine.length}</b></span>
                <span className="rounded-full bg-brand-light px-2.5 py-1 text-brand-dark">مجموع المشتريات: <b className="tabular-nums">{money(history.net)}</b></span>
                {history.free > 0 && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">قيمة المجاني: <b className="tabular-nums">{money(history.free)}</b></span>}
              </div>
              {history.mine.length === 0 ? <p className="py-4 text-center text-sm text-muted">لا فواتير لهذا المختبر بعد.</p> : (
                <div className="max-h-80 overflow-auto rounded-xl border border-line">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="sticky top-0 bg-surface text-right text-xs text-muted"><tr className="border-b border-line"><th className="px-3 py-2 font-medium">التاريخ</th><th className="px-3 py-2 font-medium">الرقم</th><th className="px-3 py-2 font-medium">البنود</th><th className="px-3 py-2 font-medium">الصافي</th><th className="px-3 py-2" /></tr></thead>
                    <tbody>
                      {history.mine.map((s) => (
                        <tr key={s.id} className={`border-b border-line last:border-0 ${s.status !== "done" ? "opacity-60" : ""}`}>
                          <td className="px-3 py-2 tabular-nums text-muted">{s.sale_date}</td>
                          <td className="px-3 py-2 font-mono text-xs" dir="ltr">{saleRef(s)}</td>
                          <td className="px-3 py-2 tabular-nums">{s.lines.length}</td>
                          <td className="px-3 py-2 font-semibold tabular-nums">{money(s.net_total)}{s.status !== "done" && <span className="ms-1 text-[10px] text-red-600">ملغاة</span>}</td>
                          <td className="px-3 py-2"><Link href={`/station/invoice/${s.id}`} className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-0.5 text-xs hover:bg-canvas"><ReceiptText className="size-3.5" /> عرض</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div>
              <div className="mb-2 text-xs font-semibold text-muted">أكثر المواد شراءً</div>
              {history.top.length === 0 ? <p className="text-sm text-muted">—</p> : (
                <ul className="flex flex-col gap-1.5">
                  {history.top.map(([name, v]) => (
                    <li key={name} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-1.5 text-sm">
                      <span className="truncate">{name}</span>
                      <b className="shrink-0 tabular-nums">{v.qty}</b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <LabsTable labs={labs} canEdit canDelete countryCode={getSettings().countryCode} api={api} onChanged={reload} />
    </div>
  );
}
