"use client";

import { InvoiceDoc } from "@/components/docs/InvoiceDoc";
import type { AppSettings } from "@/lib/settings-shared";
import { printExtras, type StationPrefs } from "@/lib/supply/prefs";

/** A sample invoice beside the settings (like the lab station's report preview): every print option shows here at once. */
export function InvoicePreview({ s, p }: { s: AppSettings; p: StationPrefs }) {
  const lines = [
    { item_name: "COSRX Snail Essence 100ml", device_name: "Sysmex XP-300", qty: 2, unit_price: 150000, discount_pct: 0, is_free: false, line_total: 300000, note: null },
    { item_name: "Fit Me Foundation", device_name: "المكياج", qty: 5, unit_price: 45000, discount_pct: 10, is_free: false, line_total: 202500, note: null },
    { item_name: "TSH Kit", device_name: "الملابس", qty: 1, unit_price: 250000, discount_pct: 100, is_free: true, line_total: 0, note: null },
  ];
  return (
    <div data-testid="settings-preview">
      <div className="mb-2 text-xs font-semibold text-muted">معاينة الفاتورة المطبوعة</div>
      <div className="overflow-hidden rounded-xl border border-line bg-canvas p-2">
        <div style={{ zoom: 0.5 }} className="pointer-events-none select-none">
          <InvoiceDoc
            s={s}
            showRep={p.showRep}
            x={printExtras(p, s)}
            extraMeta={p.printTime ? [["الوقت", "10:30"]] : []}
            sale={{ sale_no: 1001, sale_date: "2026-01-15", lab_name: "مريم حسين", lab_phone: "07701234567", gross_total: 775000, discount_total: 272500, free_value: 250000, net_total: 502500, notes: null, status: "done", rep: p.reps[0] ?? null, lines }}
          />
        </div>
      </div>
    </div>
  );
}
