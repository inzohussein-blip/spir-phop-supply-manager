"use client";

import type { ComponentProps } from "react";
import { InvoiceDoc } from "@/components/docs/InvoiceDoc";
import { DocFrame } from "@/components/docs/DocActions";
import { printExtras, type Paper, type StationPrefs } from "@/lib/supply/prefs";
import type { AppSettings } from "@/lib/settings-shared";
import { hm } from "./lines";

/**
 * The invoice (or quotation) being made on the sales board, as it prints: its time, how it is paid
 * and its due date; for a credit invoice what is paid of it and what stays owed (with «ديون سابقة»).
 */
export function BoardInvoicePreview({ settings, prefs, isQuote, paper, credit, pay, due, time, prevDebt, paidPart, owedPart, sale }: {
  settings: AppSettings; prefs: StationPrefs; isQuote: boolean; paper: Paper;
  /** A credit invoice (credit sales on, «آجل» chosen, not a quotation). */
  credit: boolean; pay: "cash" | "credit";
  /** The due date (a quotation: valid until). */
  due: string;
  /** When the invoice was saved (or the clock while it is made); null: no time printed. */
  time: number | null | undefined;
  prevDebt: number; paidPart: number; owedPart: number;
  sale: ComponentProps<typeof InvoiceDoc>["sale"];
}) {
  const meta: [string, string][] = [
    ...(time ? ([["الوقت", hm(time)]] as [string, string][]) : []),
    ...(isQuote
      ? [["صالح حتى", due || "—"]]
      : prefs.credit && pay === "credit" ? [["طريقة الدفع", "آجل"], ...(due ? [["تاريخ الاستحقاق", due] as [string, string]] : [])] : prefs.credit ? [["طريقة الدفع", "نقدي"]] : []) as [string, string][],
  ];
  return (
    <div className="mt-6 print:mt-0" data-testid="board-preview">
      <DocFrame>
        <InvoiceDoc
          s={settings}
          showRep={prefs.showRep}
          title={isQuote ? "عرض سعر" : undefined}
          showLots={prefs.lots && prefs.invoiceLots}
          extraMeta={meta}
          x={{ ...printExtras(prefs, settings), receipt: paper === "80mm" }}
          prevDebt={prevDebt}
          // A credit invoice: what is paid of it, and what stays owed (with «ديون سابقة», when shown) — as on its own page.
          totalsExtra={credit ? ([["المدفوع", paidPart], ["المتبقي (آجل)", owedPart + prevDebt]] as [string, number][]) : []}
          sale={sale}
        />
      </DocFrame>
    </div>
  );
}
