/** The statistics periods (admin dashboard and the statistics station). */
export const RANGES = [
  ["month", "هذا الشهر"],
  ["30", "آخر 30 يوم"],
  ["year", "هذه السنة"],
  ["all", "كل الفترات"],
] as const;
export type Range = (typeof RANGES)[number][0];

export function rangeStart(r: Range, now: string): string {
  if (r === "month") return `${now.slice(0, 8)}01`;
  if (r === "year") return `${now.slice(0, 4)}-01-01`;
  if (r === "30") {
    const d = new Date(`${now}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    return d.toISOString().slice(0, 10);
  }
  return "";
}
