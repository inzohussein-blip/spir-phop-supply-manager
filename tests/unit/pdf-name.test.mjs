// The PDF's name for WhatsApp on Windows (lib/pdf.ts latinFileName): Latin letters only, since that
// app shows an Arabic file name garbled («Ù…Ø®ØªØ¨Ø±…»).
import { test } from "node:test";
import assert from "node:assert/strict";

const P = await import("../../src/lib/pdf.ts");

test("an Arabic file name in Latin letters, the extension and the numbers kept", () => {
  assert.equal(P.latinFileName("مختبر الجودة - 1047.pdf"), "mkhtbr-aljwda-1047.pdf");
  assert.equal(P.latinFileName("مختبر الشفاء - ١٢٣.pdf"), "mkhtbr-alshfa-123.pdf");
  assert.equal(P.latinFileName("receipt-R-12.pdf"), "receipt-R-12.pdf");
  assert.equal(P.latinFileName("؟؟.pdf"), "document.pdf");
  assert.match(P.latinFileName(P.invoiceFileName("مختبر النور", "1047") + ".pdf"), /^[\x20-\x7e]+$/);
});
