/**
 * The authorization letter's fields as a form sends them — shared by the letters station (on the
 * device) and the admin panel (on the server), so both keep the same letter.
 */
import type { LetterItem } from "@/components/docs/LetterDoc";

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ymd = (f: FormData, k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(t(f, k, 10)) ? t(f, k, 10) : null);

export interface LetterExtras {
  items: LetterItem[];
  valid_from: string | null; valid_to: string | null;
  from_gov: string | null; to_gov: string | null; destination: string | null; purpose: string | null;
  phone: string | null; driver: string | null; vehicle: string | null; plate: string | null;
}

/** The fuller letter's fields (null when left empty), or an error. */
export function letterExtras(f: FormData): { ok: true; v: LetterExtras } | { ok: false; error: string } {
  const valid_from = ymd(f, "valid_from"), valid_to = ymd(f, "valid_to");
  if (valid_from && valid_to && valid_to < valid_from) return { ok: false, error: "نهاية مدة الكتاب قبل بدايتها" };
  let items: LetterItem[] = [];
  try {
    const raw = JSON.parse(String(f.get("items") ?? "[]")) as unknown;
    if (Array.isArray(raw)) items = raw.slice(0, 100).map((x) => x as Partial<LetterItem>).map((x) => ({
      desc: String(x.desc ?? "").trim().slice(0, 200), qty: Math.max(0, Math.round((Number(x.qty) || 0) * 1000) / 1000),
      unit: String(x.unit ?? "").trim().slice(0, 30) || null, serial: String(x.serial ?? "").trim().slice(0, 80) || null,
    })).filter((x) => x.desc && x.qty > 0);
  } catch { /* no lines */ }
  return {
    ok: true,
    v: {
      items, valid_from, valid_to,
      from_gov: t(f, "from_gov", 40) || null, to_gov: t(f, "to_gov", 40) || null,
      destination: t(f, "destination", 160) || null, purpose: t(f, "purpose", 160) || null,
      phone: t(f, "phone", 40) || null, driver: t(f, "driver", 120) || null,
      vehicle: t(f, "vehicle", 80) || null, plate: t(f, "plate", 40) || null,
    },
  };
}

/** A reissued letter's validity: from today, for as long as the first one ran. */
export function reissuedValidity(old: { valid_from?: string | null; valid_to?: string | null }, today: string, fallbackDays: number) {
  const add = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = old.valid_from && old.valid_to ? Math.round((Date.parse(`${old.valid_to}T00:00:00Z`) - Date.parse(`${old.valid_from}T00:00:00Z`)) / 86_400_000) : null;
  return { valid_from: old.valid_from ? today : null, valid_to: days != null ? add(today, days) : old.valid_to ? add(today, fallbackDays || 7) : null };
}
