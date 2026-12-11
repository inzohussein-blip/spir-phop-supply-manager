"use client";

import { ArrowRight, Pencil } from "lucide-react";
import { useRouteId } from "@/lib/local/useRouteId";
import { InvoiceDoc } from "@/components/docs/InvoiceDoc";
import { DocActions, DocFrame } from "@/components/docs/DocActions";
import { Button, EmptyState } from "@/components/ui/primitives";
import { getLabs, getSettings } from "@/lib/supply/store";
import { getQuote, quoteState, QUOTE_LABEL } from "@/lib/supply/quotes";
import { getPrefs, printExtras } from "@/lib/supply/prefs";
import { fillTemplate } from "@/lib/settings-shared";

/** One quotation (A4): print, PDF, WhatsApp. */
export default function QuotePage() {
  const id = useRouteId();
  if (!id) return null;
  const q = getQuote(id);
  if (!q) return <EmptyState title="العرض غير موجود" action={<Button href="/station/quotes">عروض الأسعار</Button>} />;
  const s = getSettings();
  const prefs = getPrefs();
  const lab = q.lab_id ? getLabs().find((l) => l.id === q.lab_id) : undefined;
  const doc = `عرض سعر رقم ${q.quote_ref}`;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button href="/station/quotes" variant="ghost"><ArrowRight className="size-4" /> العروض</Button>
          <h1 className="text-xl font-bold">{doc} — {q.lab_name}</h1>
          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">{QUOTE_LABEL[quoteState(q)]}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <DocActions fileName={`quote-${q.quote_ref}`} phone={q.lab_phone ?? lab?.phone} countryCode={s.countryCode} message={fillTemplate(s.shareMessage, { document: doc, company: s.companyName, lab: q.lab_name })} />
          {q.status === "open" && <Button href={`/station?quote=${q.id}`} variant="ghost"><Pencil className="size-4" /> فتح في لوحة البيع</Button>}
        </div>
      </div>
      <DocFrame>
        <InvoiceDoc
          s={s}
          showRep={prefs.showRep}
          x={printExtras(prefs, s)}
          title="عرض سعر"
          extraMeta={[["صالح حتى", q.valid_until]]}
          sale={{ sale_no: q.quote_no, sale_ref: q.quote_ref, sale_date: q.date, lab_name: q.lab_name, lab_phone: q.lab_phone ?? lab?.phone ?? null, lab_address: lab?.city ?? null, gross_total: q.gross_total, discount_total: q.discount_total, free_value: q.free_value, net_total: q.net_total, notes: q.notes, status: "done", rep: q.rep, lines: q.lines }}
        />
      </DocFrame>
    </div>
  );
}
