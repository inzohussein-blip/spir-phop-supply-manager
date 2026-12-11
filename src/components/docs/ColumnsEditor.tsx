"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { DEFAULT_COLS, INVOICE_COLS, type ColPick } from "@/lib/invoice-cols";

/** The printed invoice's columns: shown or hidden, renamed, moved up or down (the item, quantity, price and total always print). */
export function ColumnsEditor({ cols, onChange }: { cols: ColPick[]; onChange: (v: ColPick[]) => void }) {
  const move = (i: number, d: number) => { const n = [...cols]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div className="text-sm" data-testid="invoice-cols">
      <div className="mb-1 flex items-center justify-between text-xs text-muted">
        <span>أعمدة الفاتورة المطبوعة وترتيبها (من اليمين)</span>
        <button type="button" onClick={() => onChange(DEFAULT_COLS.map((d) => ({ ...d, t: cols.find((c) => c.k === d.k)?.t })))} className="rounded border border-line px-2 py-0.5 hover:bg-canvas" data-testid="cols-reset">الترتيب الافتراضي</button>
      </div>
      <ol className="flex flex-col gap-1 rounded-lg border border-line p-1.5">
        {cols.map((c, i) => {
          const def = INVOICE_COLS.find(([k]) => k === c.k)!;
          return (
            <li key={c.k} data-col={c.k} className="flex items-center gap-2 rounded-md px-2 py-1 odd:bg-canvas/60">
              <input type="checkbox" checked={c.on} disabled={!def[2]} onChange={(e) => onChange(cols.map((x) => (x.k === c.k ? { ...x, on: e.target.checked } : x)))} aria-label={`عمود ${def[1]}`} data-testid={`col-${c.k}`} />
              <span className="min-w-0 flex-1">
                <input defaultValue={c.t ?? ""} placeholder={def[1]} aria-label={`اسم عمود ${def[1]}`} data-testid={`col-name-${c.k}`} maxLength={30}
                  onBlur={(e) => { const t = e.target.value.trim(); if (t !== (c.t ?? "")) onChange(cols.map((x) => (x.k === c.k ? { ...x, t: t || undefined } : x))); }}
                  className="w-full max-w-40 rounded border border-transparent bg-transparent px-1 py-0.5 outline-none hover:border-line focus:border-brand focus:bg-surface" />
                {!def[2] && <span className="ms-1 text-[10px] text-muted">(ثابت)</span>}{c.k === "free" && <span className="ms-1 text-[10px] text-muted">(مع «عمود المجاني»)</span>}
              </span>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`تقديم ${def[1]}`} data-testid={`col-up-${c.k}`} className="grid size-6 place-items-center rounded border border-line disabled:opacity-30"><ChevronUp className="size-3.5" /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === cols.length - 1} aria-label={`تأخير ${def[1]}`} data-testid={`col-down-${c.k}`} className="grid size-6 place-items-center rounded border border-line disabled:opacity-30"><ChevronDown className="size-3.5" /></button>
            </li>
          );
        })}
      </ol>
      <p className="mt-1 text-[11px] text-muted">اضغط على اسم العمود لتغييره (يُترك فارغاً للاسم الأصلي). يظهر كل عمود فقط حين يكون له ما يُطبع (اللوت مع ميزة الدفعات، الخصم حين يوجد خصم، الملاحظات حين توجد).</p>
    </div>
  );
}

