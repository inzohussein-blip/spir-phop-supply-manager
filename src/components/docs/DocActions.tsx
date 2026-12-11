"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download, MessageCircle, Printer } from "lucide-react";
import { latinFileName, nodeToPdf } from "@/lib/pdf";
import type { Paper } from "@/lib/paper";
import { waLink } from "@/lib/whatsapp";

/**
 * Print / download PDF / share on WhatsApp for the A4 sheet on the page.
 *
 * WhatsApp cannot receive a file through a link, so sharing goes through the
 * device's share sheet with the PDF attached (phones and most tablets: pick
 * WhatsApp there). Where the browser cannot share files (most desktops) the PDF
 * is downloaded and WhatsApp opens on the lab's chat with the message ready —
 * attach the downloaded file there.
 */
/** The sheet on the page as a PDF file (null, with a message, when it cannot be made). */
export async function makeDocPdf(targetId: string, fileName: string, paper: Paper = "A4"): Promise<File | null> {
  const node = document.getElementById(targetId);
  if (!node) return null;
  try {
    return await nodeToPdf(node, fileName, paper);
  } catch {
    toast.error("تعذّر إنشاء ملف PDF — جرّب الطباعة ثم «حفظ كـ PDF»");
    return null;
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Send a PDF on WhatsApp: through the device's share sheet with the file attached (phones, tablets —
 *  pick WhatsApp there); where files cannot be shared (most desktops), the PDF is downloaded and the
 *  lab's chat opens with the message ready, to attach it. */
export async function sendOnWhatsApp(f: File, { phone, message, countryCode }: { phone?: string | null; message: string; countryCode: string }) {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  // WhatsApp on Windows garbles a file's Arabic name («Ù…Ø®ØªØ¨Ø±…»): there it goes in Latin letters.
  const file = /Windows/i.test(navigator.userAgent) && /[^\x20-\x7e]/.test(f.name) ? new File([f], latinFileName(f.name), { type: f.type }) : f;
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: file.name, text: message });
      return;
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return; // closed the share sheet
    }
  }
  downloadFile(f);
  const link = phone ? waLink(phone, message, countryCode) : `https://wa.me/?text=${encodeURIComponent(message)}`;
  window.open(link, "_blank", "noopener");
  toast.info("نُزِّل ملف PDF — أرفقه في محادثة واتساب التي فُتحت", { duration: 7000 });
}

export function DocActions({
  fileName,
  phone,
  message,
  countryCode,
  targetId = "doc-sheet",
  paper = "A4",
}: {
  fileName: string;
  phone?: string | null;
  message: string;
  countryCode: string;
  targetId?: string;
  /** The paper the PDF is made on (an invoice's A5; a receipt finds its own). */
  paper?: Paper;
}) {
  const [busy, setBusy] = useState<"" | "pdf" | "wa">("");

  async function onPdf() {
    setBusy("pdf");
    const f = await makeDocPdf(targetId, fileName, paper);
    if (f) downloadFile(f);
    setBusy("");
  }

  async function onWhatsApp() {
    setBusy("wa");
    const f = await makeDocPdf(targetId, fileName, paper);
    setBusy("");
    if (f) await sendOnWhatsApp(f, { phone, message, countryCode });
  }

  const btn = "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold disabled:opacity-60";
  return (
    <div className="no-print flex flex-wrap gap-2">
      <button type="button" onClick={() => window.print()} className={`${btn} border border-line text-ink hover:bg-canvas`}>
        <Printer className="size-4" /> طباعة
      </button>
      <button type="button" onClick={onPdf} disabled={!!busy} className={`${btn} bg-brand text-white hover:bg-brand-dark`}>
        <Download className="size-4" /> {busy === "pdf" ? "جارٍ الإنشاء…" : "تنزيل PDF"}
      </button>
      <button type="button" onClick={onWhatsApp} disabled={!!busy} data-testid="share-whatsapp" className={`${btn} bg-green-600 text-white hover:bg-green-700`}>
        <MessageCircle className="size-4" /> {busy === "wa" ? "جارٍ التجهيز…" : "مشاركة واتساب"}
      </button>
    </div>
  );
}

/** The scrollable frame the A4 sheet sits in on screen (phones scroll sideways). */
export function DocFrame({ children }: { children: React.ReactNode }) {
  return <div className="doc-frame max-w-full overflow-x-auto pb-6 print:overflow-visible print:p-0">{children}</div>;
}
