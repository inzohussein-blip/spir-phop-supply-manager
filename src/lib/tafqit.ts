/** A whole number in Arabic words («تفقيط»), for amounts on printed documents. */
const ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
  "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
const TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const HUNDREDS = ["", "مائة", "مئتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];
// [one, two, 3–10, 11+] of each thousands group.
const SCALES: [string, string, string, string][] = [["", "", "", ""], ["ألف", "ألفان", "آلاف", "ألف"], ["مليون", "مليونان", "ملايين", "مليون"], ["مليار", "ملياران", "مليارات", "مليار"]];

function under1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  const rest = r < 20 ? ONES[r] : r % 10 ? `${ONES[r % 10]} و${TENS[Math.floor(r / 10)]}` : TENS[Math.floor(r / 10)];
  return [HUNDREDS[h], rest].filter(Boolean).join(" و");
}

export function tafqit(value: number): string {
  let n = Math.floor(Math.abs(Number(value) || 0));
  if (n === 0) return "صفر";
  const groups: number[] = [];
  while (n > 0 && groups.length < SCALES.length) { groups.push(n % 1000); n = Math.floor(n / 1000); }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    if (i === 0) { parts.push(under1000(g)); continue; }
    const [one, two, few, many] = SCALES[i];
    if (g === 1) parts.push(one);
    else if (g === 2) parts.push(two);
    // «مئتا ألف» (two hundred before a thousand / million is construct: no ن).
    else parts.push(`${g === 200 ? "مئتا" : under1000(g)} ${g % 100 >= 3 && g % 100 <= 10 ? few : many}`);
  }
  return parts.join(" و");
}

/** «فقط … دينار عراقي لا غير». */
export const amountInWords = (v: number, currency = "دينار عراقي") => `فقط ${tafqit(v)} ${currency} لا غير`;
