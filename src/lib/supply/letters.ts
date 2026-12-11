"use client";

/**
 * Local store of the authorization-letters station (محطة كتاب التخويل) under "letters.*".
 * Everything about the letter is here: its texts (title, body, closing), its defaults and the
 * letters themselves. Only the company's letterhead (name, logo, colours, signature, stamp) comes
 * from the sales station's Settings on this device, so every document carries the same identity.
 */

import { readLS, writeLS, newId, todayYmd, downloadJson } from "@/lib/local/util";
import { kvGet, kvSet, kvRemove, kvFlush } from "@/lib/local/kv";
import type { LetterData } from "@/components/docs/LetterDoc";
import { letterExtras, reissuedValidity } from "@/lib/letterFields";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/settings-shared";
import { getSettings } from "./store";

export interface Letter extends LetterData { id: string; created_at: number; cancelled_at?: number }

const K = { letters: "letters.letters.v1", counter: "letters.counter.v1", settings: "letters.settings.v1" };

// ── The letter's own settings (محطة كتاب التخويل ← الإعدادات) ────────────────
export interface LetterSettings {
  title: string;
  body: string;
  closing: string;
  /** A new letter is valid this many days (0: no end date). */
  validDays: number;
  /** The governorate a new letter starts from ("" none). */
  fromGov: string;
  /** A code on the letter to check it is genuine. */
  qr: boolean;
}
/** The default text, stating the route and the validity when the letter has them. */
export const DEFAULT_LETTER_BODY =
  "نخوّل بموجب هذا الكتاب السيد/ة {name} {title_line}{id_line} بمراجعة {recipient} لاستلام المواد المذكورة أدناه نيابةً عنّا {route_line}، ويكون توقيعه على الاستلام ملزماً لنا. {validity_line}.";
export function getLetterSettings(): LetterSettings {
  const saved = readLS<Partial<LetterSettings> | null>(K.settings, null);
  // Before the letter had its own settings its texts lived in the sales station's Settings.
  const old = getSettings();
  return {
    title: saved?.title ?? old.letterTitle ?? DEFAULT_SETTINGS.letterTitle,
    body: saved?.body ?? (old.letterBody && old.letterBody !== DEFAULT_SETTINGS.letterBody ? old.letterBody : DEFAULT_LETTER_BODY),
    closing: saved?.closing ?? old.letterClosing ?? DEFAULT_SETTINGS.letterClosing,
    validDays: Math.max(0, Math.min(365, Math.round(Number(saved?.validDays ?? 7)))),
    fromGov: typeof saved?.fromGov === "string" ? saved.fromGov : "",
    qr: saved?.qr !== false,
  };
}
export function saveLetterSettings(v: Partial<LetterSettings>) {
  const cur = getLetterSettings();
  writeLS(K.settings, {
    title: String(v.title ?? cur.title).trim().slice(0, 80) || DEFAULT_SETTINGS.letterTitle,
    body: String(v.body ?? cur.body).trim().slice(0, 2000) || DEFAULT_LETTER_BODY,
    closing: String(v.closing ?? cur.closing).trim().slice(0, 200),
    validDays: Math.max(0, Math.min(365, Math.round(Number(v.validDays ?? cur.validDays) || 0))),
    fromGov: String(v.fromGov ?? cur.fromGov).slice(0, 40),
    qr: v.qr ?? cur.qr,
  });
}
/** The letterhead from the sales station with the letter's own texts on it. */
export function letterSheetSettings(): AppSettings {
  const l = getLetterSettings();
  return { ...getSettings(), letterTitle: l.title, letterBody: l.body, letterClosing: l.closing };
}
const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

export const getLetters = () => readLS<Letter[]>(K.letters, []).sort((a, b) => b.letter_date.localeCompare(a.letter_date) || b.created_at - a.created_at);
export const getLetter = (id: string) => getLetters().find((l) => l.id === id) ?? null;

/** Save a letter (new, or an update when `id` is sent). The number is automatic when left empty. */
export async function saveLetter(f: FormData): Promise<{ ok: boolean; id?: string; error?: string }> {
  const id = t(f, "id", 60);
  const recipient = t(f, "recipient");
  const name = t(f, "authorized_name", 120);
  if (!recipient || !name) return { ok: false, error: "الجهة واسم المخوَّل مطلوبان" };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(t(f, "letter_date", 10)) ? t(f, "letter_date", 10) : todayYmd();
  let no = t(f, "letter_no", 40);
  const list = readLS<Letter[]>(K.letters, []);
  const cur = id ? list.find((l) => l.id === id) : undefined;
  if (!no) {
    if (cur) no = cur.letter_no;
    else {
      const next = (Number(kvGet(K.counter)) || 0) + 1;
      kvSet(K.counter, String(next));
      no = `${date.slice(0, 4)}/${next}`;
    }
  }
  const ex = letterExtras(f);
  if (!ex.ok) return { ok: false, error: ex.error };
  const v: LetterData = {
    letter_no: no, letter_date: date, recipient, authorized_name: name,
    authorized_id: t(f, "authorized_id", 60) || null,
    authorized_title: t(f, "authorized_title", 120) || null,
    materials: ex.v.items.length ? null : t(f, "materials", 2000) || null,
    notes: t(f, "notes", 1000) || null,
    ...ex.v,
    status: cur?.status ?? "issued",
  };
  const saved = cur ? { ...cur, ...v } : { id: newId(), created_at: Date.now(), ...v };
  writeLS(K.letters, cur ? list.map((l) => (l.id === id ? saved : l)) : [...list, saved]);
  return { ok: true, id: saved.id };
}

/** Cancel a letter: it stays on record, and prints with «ملغى» across the page. */
export function cancelLetter(id: string) {
  writeLS(K.letters, readLS<Letter[]>(K.letters, []).map((l) => (l.id === id ? { ...l, status: "cancelled" as const, cancelled_at: Date.now() } : l)));
}
/** Issue it again: a new letter with a new number, the same details, dated today and valid for
 *  as long as the first one was. */
export function reissueLetter(id: string): string | null {
  const list = readLS<Letter[]>(K.letters, []);
  const old = list.find((l) => l.id === id);
  if (!old) return null;
  const date = todayYmd();
  const next = (Number(kvGet(K.counter)) || 0) + 1;
  kvSet(K.counter, String(next));
  const neu: Letter = {
    ...old, id: newId(), created_at: Date.now(), cancelled_at: undefined, status: "issued",
    letter_no: `${date.slice(0, 4)}/${next}`, letter_date: date,
    ...reissuedValidity(old, date, getLetterSettings().validDays),
  };
  writeLS(K.letters, [...list, neu]);
  return neu.id;
}

export async function deleteLetter(id: string): Promise<void> {
  writeLS(K.letters, readLS<Letter[]>(K.letters, []).filter((l) => l.id !== id));
}

export function downloadLettersBackup() {
  downloadJson(`letters-backup-${todayYmd()}.json`, { app: "spir-supply-letters", version: 1, at: Date.now(), data: { [K.letters]: kvGet(K.letters), [K.counter]: kvGet(K.counter), [K.settings]: kvGet(K.settings) } });
}
export async function importLettersBackup(raw: unknown): Promise<boolean> {
  const b = raw as { app?: string; data?: Record<string, unknown> };
  if (!b || b.app !== "spir-supply-letters" || !b.data) return false;
  for (const k of [K.letters, K.counter, K.settings]) {
    const v = b.data[k];
    if (typeof v === "string") kvSet(k, v);
    else if (k !== K.settings) kvRemove(k); // an older backup has no settings: keep this device's
  }
  await kvFlush();
  return true;
}
