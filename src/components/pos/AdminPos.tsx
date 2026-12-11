"use client";

import { useOffline } from "@/components/offline/OfflineProvider";
import { updateSale, labHistory } from "@/app/actions/sales";
import { saveQuote } from "@/app/actions/quotes";
import { expiredTakes } from "@/app/actions/stock";
import { PosTerminal, type PosEdit, type PosFromQuote, type PosItem, type PosLab, type LabPriceMap, type PosPromo } from "./PosTerminal";

/** The admin panel's point of sale: saves to the database, or queues the sale while offline; with
 *  `edit`, changes a saved invoice. */
export function AdminPos(props: {
  labs: PosLab[]; items: PosItem[]; initialLab: string; defaultDate: string; edit?: PosEdit | null; creditDays: number;
  fromQuote?: PosFromQuote | null; labPrices: LabPriceMap; promos: PosPromo[]; startAsQuote?: boolean; reps: string[];
  belowCostPolicy?: "warn" | "block"; warnExpired?: boolean;
}) {
  const { submitSale } = useOffline();
  return (
    <PosTerminal {...props} checkExpired={props.warnExpired ? expiredTakes : undefined} credit onSave={submitSale} onUpdate={updateSale} invoiceHref={(id) => `/sales/${id}`}
      onSaveQuote={saveQuote} quoteHref={(id) => `/quotes/${id}`} loadHistory={labHistory} />
  );
}
