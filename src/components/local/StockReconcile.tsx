"use client";

import { useEffect } from "react";
import { reconcileStock } from "@/lib/supply/store";
import { KV_REMOTE_EVENT } from "@/lib/local/kv";

/** Stock balances follow the movement history (see reconcileStock): on open, and each time records
 *  arrive from the company's other devices — in every station that shows or changes the stock. */
export function StockReconcile() {
  useEffect(() => {
    reconcileStock();
    const onRemote = () => { reconcileStock(); };
    window.addEventListener(KV_REMOTE_EVENT, onRemote);
    return () => window.removeEventListener(KV_REMOTE_EVENT, onRemote);
  }, []);
  return null;
}
