"use client";

import { useState } from "react";
import { getPrefs, savePrefs } from "@/lib/supply/prefs";

/** «الإدخال المخزني والأسعار»: the suggested sale price of a new material, and a sale price below cost. */
export function EntryPrefs() {
  const [p, setP] = useState(getPrefs);
  const [msg, setMsg] = useState("");
  const set = (patch: Parameters<typeof savePrefs>[0]) => { savePrefs(patch); setP(getPrefs()); setMsg("حُفظ."); };
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)]" data-testid="entry-prefs">
      <div className="mb-1 text-sm font-semibold">الإدخال المخزني والأسعار</div>
      <p className="mb-3 text-xs text-muted">يُطبَّق على «إدخال مخزني» في المشتريات والمخزن وفي «استلام بضاعة» بمحطة البيع.</p>
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex flex-wrap items-center gap-2">
          <input type="checkbox" checked={p.suggestMargin} onChange={(e) => set({ suggestMargin: e.target.checked })} aria-label="اقتراح سعر البيع" className="size-4" />
          اقتراح سعر البيع للمادة الجديدة = سعر الشراء +
          <input type="number" min={0} max={1000} value={p.defaultMargin} disabled={!p.suggestMargin} onChange={(e) => set({ defaultMargin: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} aria-label="هامش الربح الافتراضي" dir="ltr" className="w-20 rounded-lg border border-line bg-surface px-2 py-1 text-center tabular-nums disabled:opacity-50" />
          %
          <span className="basis-full text-xs text-muted">عند الإيقاف تبقى خانة سعر البيع فارغة وتكتبه بنفسك (إلزامي للمادة الجديدة).</span>
        </label>
        <label className="flex flex-wrap items-center gap-2">سعر بيع أقل من سعر الشراء:
          <select value={p.belowCostPolicy} onChange={(e) => set({ belowCostPolicy: e.target.value as "warn" | "block" })} aria-label="سعر بيع أقل من الشراء" className="rounded-lg border border-line bg-surface px-2 py-1">
            <option value="warn">تنبيه فقط (يُسمح بالحفظ)</option>
            <option value="block">منع الحفظ</option>
          </select>
        </label>
      </div>
      {msg && <p className="mt-2 text-xs text-brand-dark" role="status">{msg}</p>}
    </div>
  );
}
