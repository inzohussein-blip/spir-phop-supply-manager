/** The paper a document prints on: A4, A5 (the A4 sheet scaled down), half an A4 across (A5L), or an 80 mm receipt roll.
 *  Shared by the stations, the admin panel and the PDF maker (src/lib/pdf.ts). */
export type Paper = "A4" | "A5" | "80mm" | "A5L";

/** The print rule for the paper. A receipt's length follows its content: the page is set to it
 *  by <ReceiptPage /> (a page size must be two lengths — «80mm auto» is not valid and was ignored). */
export function paperCss(paper: Paper): string {
  if (paper === "80mm") return "@media print { @page { size: 80mm 297mm; margin: 0; } }";
  // Half an A4 sheet, across (a receipt voucher): the sheet keeps its width, at half the height.
  if (paper === "A5L") return "@media print { @page { size: A5 landscape; margin: 0; } .doc-sheet { min-height: 147mm !important; } }";
  return `@media print { @page { size: ${paper}; margin: 0; } ${paper === "A5" ? ".doc-sheet { zoom: calc(0.705 * var(--fit, 1)); }" : ""} }`;
}

/** Page size in PDF points (1 pt = 1/72 in). */
export const PAPER_PT: Record<Paper, [number, number]> = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  A5L: [595.28, 419.53],
  "80mm": [226.77, 0], // the length follows the receipt
};
