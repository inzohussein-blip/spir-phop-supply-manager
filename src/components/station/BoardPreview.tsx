"use client";

import { useState } from "react";
import { AlertTriangle, CalendarDays, ChevronDown, ChevronLeft, Gift, History, Minus, Plus, StickyNote, X } from "lucide-react";
import type { StationPrefs } from "@/lib/supply/prefs";
import { money } from "@/lib/utils";

const box = "rounded-lg border border-line bg-surface px-2 py-1.5 text-sm tabular-nums";

/**
 * «كيف تبدو الشاشة»: a sample line of the sales board drawn from the options above, so each choice
 * shows what it changes (the free box, the folded details, the cost, the summary bar, the date…).
 * Only a picture: nothing here is saved.
 */
export function BoardPreview({ p }: { p: StationPrefs }) {
  const [open, setOpen] = useState(false);
  const [gift, setGift] = useState(false);
  const qty = 10, free = p.freeInput === "button" && !gift ? 0 : 2, price = 100000;
  const disc = p.discountKind === "amount" ? 50000 : 5;
  const net = qty * price - (p.discountKind === "amount" ? disc : (qty * price * disc) / 100);
  const fi = p.freeInput;
  const freeBox = <span className={`${box} inline-block w-12 text-center`}>{free}</span>;
  return (
    <div className="rounded-2xl border border-dashed border-brand/40 bg-canvas/40 p-4" data-testid="board-preview-settings" data-free={fi}>
      <div className="mb-2 flex items-center justify-between text-xs">
        <b className="text-brand-dark">كيف تبدو شاشة البيع</b>
        <span className="text-muted">مثال يتغيّر مع الخيارات أعلاه — اضغط المثلث و🎁 لتجربتهما</span>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-lg border border-line bg-surface px-2 py-1">المختبر: مختبر المثال</span>
        {p.autoDate
          ? <span className="inline-flex items-center gap-1 rounded-lg bg-surface px-2 py-1 text-muted"><CalendarDays className="size-3.5" /> تاريخ تلقائي (اليوم)</span>
          : <span className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1"><CalendarDays className="size-3.5" /> حقل التاريخ</span>}
        <span className="rounded-lg border border-brand bg-brand-light/60 px-2 py-1">Test Kit{p.showStock ? " · الرصيد 48" : ""}</span>
      </div>
      <div className="rounded-xl border border-line bg-surface p-2.5">
        <div className="mb-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">Test Kit</span>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="preview-more"
            className="inline-flex items-center gap-0.5 rounded-md border border-line px-1 py-0.5 text-[10px] text-muted hover:bg-canvas">
            {open ? <ChevronDown className="size-3" /> : <ChevronLeft className="size-3" />}
            {p.lastPrice && <History className="size-3 text-violet-600" />}
            {fi === "fold" && <span className="inline-flex items-center text-emerald-700"><Gift className="size-3" />{free}</span>}
            <StickyNote className="size-3" />
          </button>
          <span className="grid size-6 place-items-center text-muted"><X className="size-3.5" /></span>
        </div>
        <div className={`grid gap-1.5 text-[11px] text-muted ${fi === "column" ? "grid-cols-[1.5fr_0.45fr_1.25fr_0.9fr]" : "grid-cols-[1.6fr_1.1fr_0.9fr]"}`}>
          <div>
            <div className="flex items-center justify-between">
              <span>{fi === "plus" ? "الكمية + المجاني" : "الكمية"}</span>
              {fi === "button" && (
                <button type="button" onClick={() => setGift(!gift)} data-testid="preview-gift" className={`inline-flex items-center gap-0.5 rounded px-1 leading-5 ${gift ? "bg-emerald-50 font-semibold text-emerald-700" : "hover:bg-canvas"}`}>
                  <Gift className="size-3" />{gift ? free : ""}
                </button>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1">
              <span className="grid size-7 place-items-center rounded-md border border-line"><Minus className="size-3" /></span>
              <span className={`${box} min-w-14 flex-1 text-center`} dir="ltr">{fi === "plus" ? `${qty}+${free}` : qty}</span>
              <span className="grid size-7 place-items-center rounded-md border border-line"><Plus className="size-3" /></span>
            </div>
            {fi === "button" && gift && <div className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني {freeBox}</div>}
          </div>
          {fi === "column" && <div className="font-semibold text-emerald-700">مجاني<div className="mt-0.5">{freeBox}</div></div>}
          <div>السعر<div className={`mt-0.5 ${box}`}>{money(price)}</div></div>
          <div>الخصم ({p.discountKind === "amount" ? "مبلغ" : "%"})<div className={`mt-0.5 ${box}`}>{p.discountKind === "amount" ? money(disc) : disc}</div></div>
        </div>
        {fi === "row" && <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني Free {freeBox}</div>}
        {open && (
          <div className="mt-1.5 flex flex-col gap-1.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {fi === "fold" && <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><Gift className="size-3.5" /> مجاني {freeBox}</span>}
              <span className={`${box} flex-1 text-muted`}>ملاحظة على المادة…</span>
            </div>
            {p.lastPrice && <p className="flex items-center gap-1 text-violet-700"><History className="size-3" /> آخر سعر لهذا المختبر: <b>{money(95000)}</b> <span className="rounded border border-violet-300 px-1.5 font-semibold">اعتماده</span></p>}
            <p className="flex items-center gap-1 font-medium text-amber-700"><AlertTriangle className="size-3.5" /> السعر بعد الخصم أقل من الكلفة (يظهر عند الحاجة)</p>
          </div>
        )}
        {p.boardCost && <p className="mt-1 text-[11px] text-muted">الكلفة {money(60000)} · الربح {money(net - (qty + free) * 60000)} (على الشاشة فقط)</p>}
      </div>
      {p.lineSummary && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-surface px-3 py-2 text-xs" data-testid="preview-summary">
          <span>المواد <b>1</b></span><span>الكمية <b>{qty}</b></span><span>المجاني <b className="text-emerald-700">{free}</b></span>
          <span>الخصومات <b className="text-red-600">{money(qty * price - net)}</b></span>
        </div>
      )}
      <div className="mt-2 flex justify-between rounded-xl bg-brand-light/50 px-3 py-2 text-sm"><span className="font-bold">الصافي</span><b className="tabular-nums text-brand-dark">{money(net)}</b></div>
    </div>
  );
}
