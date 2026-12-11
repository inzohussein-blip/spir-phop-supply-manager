"use client";

import { useEffect, useRef } from "react";

const PX_PER_MM = 96 / 25.4;
/** Below this the sheet would be too small to read: it goes onto more pages instead (the table's
 *  header repeating on each). */
const MIN_FIT = 0.6;

/**
 * Keeps a printed sheet on one page (Settings → «الطباعة في صفحة واحدة»). Just before printing, the
 * sheet's own content is measured; when it is taller than the page (less the printer's safety margin),
 * the sheet is drawn smaller by just enough (`--fit`), so its lower part — the totals, the signature,
 * the footer — does not slip onto a second page. The safety margin also shortens the empty sheet
 * (`--print-safe`), for printers that cannot print to the paper's edge or add margins of their own.
 */
export function PrintFit({ fit, safeMm, pageMm = 297 }: { fit: boolean; safeMm: number; pageMm?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const sheet = ref.current?.closest<HTMLElement>(".doc-sheet");
    if (!sheet) return;
    const safe = Math.max(0, Math.min(30, safeMm || 0));
    sheet.style.setProperty("--print-safe", `${Math.max(1, safe)}mm`);
    const measure = () => {
      if (!fit) { sheet.style.removeProperty("--fit"); return; }
      // The content's own height (the sheet otherwise stretches to a full page).
      const prev = sheet.style.minHeight;
      sheet.style.minHeight = "0";
      const natural = sheet.offsetHeight;
      sheet.style.minHeight = prev;
      const room = (pageMm - Math.max(1, safe)) * PX_PER_MM;
      const f = natural > room ? room / natural : 1;
      if (f < 1 && f >= MIN_FIT) sheet.style.setProperty("--fit", String(Math.floor(f * 1000) / 1000));
      else sheet.style.removeProperty("--fit");
    };
    measure();
    window.addEventListener("beforeprint", measure);
    const ro = new ResizeObserver(measure);
    ro.observe(sheet);
    return () => { window.removeEventListener("beforeprint", measure); ro.disconnect(); };
  }, [fit, safeMm, pageMm]);
  return <span ref={ref} hidden data-testid="print-fit" />;
}
