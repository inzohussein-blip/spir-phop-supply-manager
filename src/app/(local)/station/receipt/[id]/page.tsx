"use client";

import { ArrowRight } from "lucide-react";
import { useRouteId } from "@/lib/local/useRouteId";
import { ReceiptVoucherDoc } from "@/components/docs/ReceiptVoucherDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button, EmptyState } from "@/components/ui/primitives";
import { getPayments, getSales, getLabs, getSettings, saleRef } from "@/lib/supply/store";
import { METHOD } from "@/lib/supply/finance";
import { getPrefs, paperCss, printExtras, voucherOptions } from "@/lib/supply/prefs";
import { fillTemplate } from "@/lib/settings-shared";

/** A receipt voucher («سند قبض»): print, PDF, WhatsApp — on its own form (Settings → «سند القبض»). */
export default function ReceiptPage() {
  const id = useRouteId();
  if (!id) return null;
  const p = getPayments().find((x) => x.id === id);
  if (!p) return <EmptyState title="السند غير موجود" action={<Button href="/station/receipts">سندات القبض</Button>} />;
  const s = getSettings();
  const prefs = getPrefs();
  const o = voucherOptions(prefs);
  const lab = getLabs().find((l) => l.id === p.lab_id);
  const sale = p.sale_id ? getSales().find((x) => x.id === p.sale_id) : undefined;
  const doc = `${o.title || "سند قبض"} رقم ${p.receipt_ref}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/station/receipts" variant="ghost"><ArrowRight className="size-4" /> سندات القبض</Button>
          <h1 className="text-xl font-bold">{doc} — {p.lab_name}</h1>
        </div>
        <DocActions fileName={`receipt-${p.receipt_ref}`} paper={o.paper} phone={lab?.phone} countryCode={s.countryCode}
          message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: p.lab_name })} />
      </div>
      <style>{paperCss(o.paper)}</style>
      <DocFrame>
        <ReceiptVoucherDoc s={s} x={printExtras(prefs, s)} o={o} v={{
          ref: p.receipt_ref, date: p.date, time: p.time, from: p.lab_name, amount: p.amount, method: METHOD[p.method],
          forText: p.for_text, note: p.note, invoice: sale ? saleRef(sale) : undefined, prev: p.prev_balance, next: p.new_balance, receivedBy: p.received_by ?? p.rep,
        }} />
      </DocFrame>
    </div>
  );
}
