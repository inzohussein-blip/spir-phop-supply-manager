"use client";

import { useEffect } from "react";
import { latinDigits } from "@/lib/digits";

const NUMERIC = (el: HTMLInputElement) =>
  el.type === "number" || el.type === "tel" || el.inputMode === "numeric" || el.inputMode === "decimal" || el.dataset.digits === "latin";

/**
 * Every number box in the app (stations and panel) takes English digits: a digit typed or pasted
 * from an Arabic keyboard (٣) goes in as 3 — a number box would otherwise refuse it or read it as 0.
 */
export function DigitsLatin() {
  useEffect(() => {
    const onBeforeInput = (e: InputEvent) => {
      const el = e.target as HTMLInputElement | null;
      if (!el || el.tagName !== "INPUT" || !NUMERIC(el) || !e.data || !/[٠-٩۰-۹٫٬]/.test(e.data)) return;
      e.preventDefault();
      // Inserted as typing, so the page's own handlers see a normal change.
      document.execCommand("insertText", false, latinDigits(e.data));
    };
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLInputElement | null;
      const text = e.clipboardData?.getData("text") ?? "";
      if (!el || el.tagName !== "INPUT" || !NUMERIC(el) || !/[٠-٩۰-۹٫٬]/.test(text)) return;
      e.preventDefault();
      document.execCommand("insertText", false, latinDigits(text));
    };
    document.addEventListener("beforeinput", onBeforeInput as EventListener, true);
    document.addEventListener("paste", onPaste, true);
    return () => {
      document.removeEventListener("beforeinput", onBeforeInput as EventListener, true);
      document.removeEventListener("paste", onPaste, true);
    };
  }, []);
  return null;
}
