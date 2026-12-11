"use client";

import { findLot } from "@/lib/supply/store";

/**
 * Entering a lot number that already exists with another expiry: ask whether to change that
 * batch's expiry (OK) or keep it (Cancel). Returns the expiry to save with the entry.
 */
export function confirmLotExpiry(item: string | { name: string; device: string }, lot: string, expiry: string): string {
  if (!lot.trim() || !expiry) return expiry;
  const found = findLot(item, lot);
  if (!found?.expiry || found.expiry === expiry) return expiry;
  const ok = window.confirm(`اللوت «${found.lot}» موجود مسبقاً بتاريخ انتهاء ${found.expiry}.\n\nموافق: تحديث تاريخه إلى ${expiry}\nإلغاء: إبقاء ${found.expiry} وإضافة الكمية إليه`);
  return ok ? expiry : found.expiry;
}
