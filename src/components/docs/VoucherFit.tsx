"use client";

import { useEffect, useState } from "react";

/** Half an A4 sheet holds the voucher; a taller letterhead (a big logo, long header text) would push it
 *  onto a second page — then it is printed a little smaller instead, still on one page. */
export function VoucherFit({ height = 559 }: { height?: number }) {
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("#doc-sheet");
    if (!el) return;
    const measure = () => { const h = el.offsetHeight; setZoom(h > height + 2 ? Math.floor((height / h) * 1000) / 1000 : 1); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("beforeprint", measure);
    return () => { ro.disconnect(); window.removeEventListener("beforeprint", measure); };
  }, [height]);
  return zoom < 1 ? <style>{`@media print { #doc-sheet { zoom: ${zoom}; } }`}</style> : null;
}
