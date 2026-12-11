/**
 * WhatsApp helpers. A wa.me link opens a chat with a pre-filled message; files
 * cannot ride on it, so the PDF itself goes through the device's share sheet
 * when it supports files (phones), otherwise it is downloaded to be attached.
 */

/** Local numbers to international: "0770 123 4567" → "9647701234567" (country code from Settings). */
export function normalizePhone(phone: string, countryCode = "964"): string {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = countryCode + d.slice(1);
  else if (!d.startsWith(countryCode) && d.length <= 10) d = countryCode + d;
  return d;
}

export function waLink(phone: string, message: string, countryCode = "964"): string {
  const to = normalizePhone(phone, countryCode);
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}
