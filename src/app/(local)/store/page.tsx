"use client";

import { StockBook } from "@/components/station/StockBook";

/** The purchasing station's home: purchases, stock and prices on one page (buying from a supplier and its log first; the stock and prices one tab away). */
export default function PurchasesPage() {
  return <StockBook mode="purchase" view="purchases" />;
}
