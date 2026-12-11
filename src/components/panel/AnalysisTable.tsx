"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import type { Row } from "@/lib/panel/analysis";
import { money } from "@/lib/utils";

const CAP = 50;

/** One table of «التقارير المتقدمة»: a search over its rows, and the first 50 unless «عرض الكل». */
export function AnalysisTable({ title, rows, first, testId }: { title: string; rows: Row[]; first: string; testId: string }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const t = q.trim().toLowerCase();
  const hits = t ? rows.filter((r) => r.label.toLowerCase().includes(t) || (r.sub ?? "").toLowerCase().includes(t)) : rows;
  const shown = all ? hits : hits.slice(0, CAP);
  return (
    <Card className="data-table p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
        <span className="font-semibold">{title} <span className="text-xs font-normal text-muted tabular-nums">({rows.length})</span></span>
        {rows.length > 0 && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1.5 right-2 size-3.5 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`بحث في ${first}…`} aria-label={`بحث في ${title}`} data-testid={`${testId}-search`}
              className="w-44 rounded-md border border-line bg-surface py-1 pr-7 pl-2 text-xs outline-none focus:border-brand" />
          </div>
        )}
      </div>
      <table className="text-sm" data-testid={testId}>
        <thead><tr><th>{first}</th><th>الكمية</th><th>الصافي</th><th>الكلفة</th><th>الربح</th><th>الهامش</th></tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted">لا مبيعات في الفترة</td></tr>}
          {rows.length > 0 && hits.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted">لا نتائج لـ «{q}»</td></tr>}
          {shown.map((r) => (
            <tr key={r.key} data-row={r.label}>
              <td>{r.label}{r.sub ? <div className="text-xs text-muted">{r.sub}</div> : null}</td>
              <td className="tabular-nums">{r.qty}</td><td className="tabular-nums">{money(r.net)}</td><td className="tabular-nums text-muted">{money(r.cost)}</td>
              <td className={`tabular-nums font-semibold ${r.profit < 0 ? "text-red-600" : ""}`}>{money(r.profit)}</td><td className="tabular-nums">{r.margin}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hits.length > CAP && (
        <div className="border-t border-line px-4 py-2 text-center text-xs">
          <button type="button" onClick={() => setAll(!all)} data-testid={`${testId}-all`} className="font-semibold text-brand-dark hover:underline">
            {all ? `عرض أول ${CAP} فقط` : `عرض الكل (${hits.length})`}
          </button>
        </div>
      )}
    </Card>
  );
}
