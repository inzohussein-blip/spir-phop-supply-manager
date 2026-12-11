"use client";

import { FileSpreadsheet } from "lucide-react";
import { xlsx, type Cell } from "@/lib/xlsx";
import type { Analysis } from "@/lib/panel/analysis";

/** The deeper reports as an Excel workbook (one sheet per table). */
export function AnalysisExcel({ a }: { a: Analysis }) {
  function download() {
    const rows = (xs: Analysis["items"], first: string): Cell[][] => [[first, "الكمية", "الصافي", "الكلفة", "الربح", "الهامش %"], ...xs.map((r) => [r.label, r.qty, r.net, r.cost, r.profit, r.margin])];
    const sheets = [
      { name: "ربحية المواد", rows: rows(a.items, "المادة") },
      { name: "ربحية المختبرات", rows: rows(a.labs, "المختبر") },
      { name: "حسب الجهاز", rows: rows(a.devices, "الجهاز") },
      { name: "مقارنة الفترات", rows: [["", "هذه الفترة", "الفترة السابقة"], ...a.compare.map((c) => [c.label, c.now, c.before])] as Cell[][] },
      { name: "أعمار الديون", rows: [["المدة", "المبلغ", "الفواتير"], ...a.aging.map((g) => [g.label, g.amount, g.count])] as Cell[][] },
      { name: "المندوبون", rows: [["المندوب", "الفواتير", "الصافي", "الربح", "النسبة %", "العمولة"], ...a.reps.map((r) => [r.rep, r.sales, r.net, r.profit, r.rate, r.commission])] as Cell[][] },
    ];
    const url = URL.createObjectURL(new Blob([xlsx(sheets) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const el = document.createElement("a");
    el.href = url; el.download = `analysis-${a.from || "all"}-${a.to || "now"}.xlsx`;
    document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return <button type="button" onClick={download} data-testid="analysis-excel" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas"><FileSpreadsheet className="size-4" /> Excel</button>;
}
