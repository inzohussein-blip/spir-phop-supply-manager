/**
 * Dependency-free PDF maker for the browser: the on-screen sheet is captured
 * as an image (so Arabic/RTL text renders exactly as shown) and placed on pages
 * of the document's paper (A4, A5 — the same sheet scaled down — or one 80 mm
 * receipt as long as its content). Tall sheets are split across several pages.
 */

import { PAPER_PT, type Paper } from "@/lib/paper";

type Page = { jpeg: Uint8Array; w: number; h: number };

function dataUrlBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** Cut a tall image into page-proportioned JPEG slices (pageW × pageH points; one slice when pageH is 0). */
async function sliceIntoPages(src: string, pageW: number, pageH0: number): Promise<Page[]> {
  const img = await loadImage(src);
  const w = img.naturalWidth;
  const pageH = pageH0 ? Math.round((w * pageH0) / pageW) : img.naturalHeight;
  const pages: Page[] = [];
  for (let y = 0; y < img.naturalHeight; y += pageH) {
    const h = Math.min(pageH, img.naturalHeight - y);
    // A last sliver of a few pixels (rounding) is not worth a page.
    if (pages.length && h < 8) break;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, y, w, h, 0, 0, w, h);
    pages.push({ jpeg: dataUrlBytes(c.toDataURL("image/jpeg", 0.92)), w, h });
  }
  return pages;
}

function buildPdf(pages: Page[], pageW: number, pageH0: number, drawW = pageW): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Uint8Array | string) => {
    const u = typeof b === "string" ? enc.encode(b) : b;
    chunks.push(u);
    size += u.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // 1: catalog, 2: pages, then 3 objects per page: page, content, image.
  const pageIds = pages.map((_, i) => 3 + i * 3);
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const id = pageIds[i];
    const drawH = (p.h / p.w) * drawW;
    const pageH = pageH0 || drawH;
    const content = `q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${((pageW - drawW) / 2).toFixed(2)} ${(pageH - drawH).toFixed(2)} cm /Im0 Do Q`;
    obj(id, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH.toFixed(2)}] ` +
          `/Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`
      )
    );
    obj(id + 1, () => {
      push(`<< /Length ${content.length} >>\nstream\n`);
      push(content);
      push("\nendstream");
    });
    obj(id + 2, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB ` +
          `/BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`
      );
      push(p.jpeg);
      push("\nendstream");
    });
  });

  const total = 3 + pages.length * 3;
  const xref = size;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

/**
 * An invoice's file name: the lab's name and the invoice number («مختبر الدريمي - 1021»), so the file
 * says whose it is in WhatsApp and the downloads folder. Characters a file name cannot hold are left out;
 * no lab name: «فاتورة - 1021».
 */
export function invoiceFileName(labName: string | null | undefined, ref: string): string {
  const lab = String(labName ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${lab || "فاتورة"} - ${ref}`;
}

const LATIN: Record<string, string> = {
  "ا": "a", "أ": "a", "إ": "e", "آ": "a", "ء": "", "ؤ": "o", "ئ": "e", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h",
  "خ": "kh", "د": "d", "ذ": "th", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a",
  "غ": "gh", "ف": "f", "ق": "q", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "ة": "a", "و": "w", "ي": "y", "ى": "a",
  "پ": "p", "چ": "ch", "گ": "g", "ڤ": "v", "ـ": "",
};
/**
 * A file name in Latin letters only, for WhatsApp on Windows: it reads a file's Arabic name in the wrong
 * encoding and shows «Ù…Ø®ØªØ¨Ø±…» instead. Arabic letters are written as they sound («مختبر الجودة - 1047»
 * → «mkhtbr-aljwda-1047»), Arabic-Indic digits as 0–9; anything else not plain becomes «-».
 */
export function latinFileName(name: string): string {
  const ext = /\.[a-z0-9]{1,5}$/i.exec(name)?.[0] ?? "";
  const base = name.slice(0, name.length - ext.length).normalize("NFC").replace(/[\u064B-\u0652\u0670]/g, "");
  let out = "";
  for (const ch of base) {
    const code = ch.charCodeAt(0);
    if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (ch in LATIN) out += LATIN[ch];
    else out += /[A-Za-z0-9_]/.test(ch) ? ch : "-";
  }
  const clean = out.replace(/-+/g, "-").replace(/^-|-$/g, "");
  return (clean || "document") + ext;
}

/** Capture a DOM node (the sheet, or the 80 mm receipt) and return it as a PDF file on its paper. */
export async function nodeToPdf(node: HTMLElement, fileName: string, paper: Paper = "A4"): Promise<File> {
  const { toJpeg } = await import("html-to-image");
  // The copy is drawn in a frame of the sheet's own size, with the sheet's computed styles: its margin on
  // screen (centred by mx-auto: 151px each side on a wide screen; negative when the frame is narrower
  // than the sheet) would shift the drawing inside that frame and cut off one edge. No margin on the copy.
  const src = await toJpeg(node, {
    pixelRatio: 2, backgroundColor: "#ffffff", quality: 0.95, cacheBust: true,
    width: node.offsetWidth, height: node.offsetHeight,
    style: { margin: "0", marginLeft: "0", marginRight: "0", marginTop: "0", marginBottom: "0" },
  });
  // The receipt is drawn 72 mm wide: on its 80 mm page with the same margin each side.
  const receipt = node.classList.contains("doc-receipt");
  const [pageW, pageH] = PAPER_PT[receipt ? "80mm" : paper === "80mm" ? "A4" : paper];
  let drawW = receipt ? node.getBoundingClientRect().width * 0.75 : pageW; // px → pt, its own width
  // Half an A4 across (a receipt voucher): always one page — a taller sheet is drawn a little smaller.
  if (paper === "A5L") {
    const r = node.offsetHeight / node.offsetWidth;
    if (pageW * r > pageH) drawW = pageH / r;
    return new File([buildPdf(await sliceIntoPages(src, drawW, 0), pageW, pageH, drawW)], fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`, { type: "application/pdf" });
  }
  const blob = buildPdf(await sliceIntoPages(src, drawW, pageH), pageW, pageH, drawW);
  return new File([blob], fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`, { type: "application/pdf" });
}
