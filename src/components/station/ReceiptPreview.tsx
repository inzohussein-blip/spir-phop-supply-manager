"use client";

import { ReceiptVoucherDoc } from "@/components/docs/ReceiptVoucherDoc";
import type { AppSettings } from "@/lib/settings-shared";
import { printExtras, voucherOptions, type StationPrefs } from "@/lib/supply/prefs";

/** A sample receipt voucher beside its settings: the letterhead and font of the invoice, its own options. */
export function ReceiptPreview({ s, p }: { s: AppSettings; p: StationPrefs }) {
  return (
    <div data-testid="receipt-preview">
      <div className="mb-2 text-xs font-semibold text-muted">معاينة سند القبض</div>
      <div className="overflow-hidden rounded-xl border border-line bg-canvas p-2">
        <div style={{ zoom: 0.5 }} className="pointer-events-none select-none">
          <ReceiptVoucherDoc fit={false} s={s} x={printExtras(p, s)} o={voucherOptions(p)} v={{
            ref: "345", date: "2026-02-18", time: "09:00", from: "مختبر النور", amount: 250000, method: "نقداً",
            forText: "تسديد جزء من الحساب", prev: 832000, next: 582000, receivedBy: "مرتضى",
          }} />
        </div>
      </div>
    </div>
  );
}
