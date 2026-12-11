"use client";

import { useEffect, useState } from "react";

/** The 80 mm receipt's printed page: as long as the receipt itself (measured on screen and again just
 *  before printing), so a roll printer cuts it where it ends and a PDF holds it on one page. */
export function ReceiptPage() {
  const [mm, setMm] = useState(0);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(".doc-receipt");
    if (!el) return;
    const measure = () => setMm(Math.ceil(el.getBoundingClientRect().height / 3.7795) + 2);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("beforeprint", measure);
    return () => { ro.disconnect(); window.removeEventListener("beforeprint", measure); };
  }, []);
  return mm ? <style>{`@media print { @page { size: 80mm ${mm}mm; margin: 0; } }`}</style> : null;
}
