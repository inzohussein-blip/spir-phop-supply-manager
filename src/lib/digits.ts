/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits, and the Arabic decimal/thousands marks, as plain
 *  English digits — a number typed on an Arabic keyboard reads the same as 1 2 3. */
export function latinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
}
/** A typed amount or quantity as a number (thousands commas and spaces ignored; NaN → 0). */
export const toNumber = (s: string | number | null | undefined) => {
  const n = Number(latinDigits(String(s ?? "")).replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
