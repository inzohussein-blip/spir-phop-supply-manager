"use server";

import { revalidatePath } from "next/cache";
import { query, queryOne } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { isoDate, today } from "@/lib/utils";
import { ensurePanel } from "@/lib/panel/schema";
import { getPanelPrefs } from "@/lib/panel/prefs";
import { letterExtras, reissuedValidity } from "@/lib/letterFields";

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const COLS = `letter_no, letter_date, recipient, authorized_name, authorized_id, authorized_title, materials, notes,
  items, valid_from, valid_to, from_gov, to_gov, destination, purpose, phone, driver, vehicle, plate`;

/** Save an authorization letter (new, or an update when `id` is sent). Number is automatic when left empty. */
export async function saveLetter(formData: FormData): Promise<{ ok: boolean; id?: string; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  await ensurePanel();
  const id = t(formData, "id", 40);
  const recipient = t(formData, "recipient", 200);
  const name = t(formData, "authorized_name", 120);
  if (!recipient || !name) return { ok: false, error: "الجهة واسم المخوَّل مطلوبان" };
  const ex = letterExtras(formData);
  if (!ex.ok) return { ok: false, error: ex.error };
  const date = isoDate(formData.get("letter_date"), today());
  let no = t(formData, "letter_no", 40);
  if (!no && !id) {
    const r = await queryOne<{ n: string }>(`select nextval('letter_no_seq')::text as n`);
    no = `${date.slice(0, 4)}/${r?.n ?? "1"}`;
  }
  const e = ex.v;
  const vals = [
    no, date, recipient, name,
    t(formData, "authorized_id", 60) || null,
    t(formData, "authorized_title", 120) || null,
    e.items.length ? null : t(formData, "materials", 2000) || null,
    t(formData, "notes", 1000) || null,
    JSON.stringify(e.items), e.valid_from, e.valid_to, e.from_gov, e.to_gov, e.destination, e.purpose, e.phone, e.driver, e.vehicle, e.plate,
  ];
  let saved: string;
  if (id) {
    const cur = await queryOne<{ status: string }>(`select status from authorization_letters where id = $1`, [id]);
    if (!cur) return { ok: false, error: "الكتاب غير موجود" };
    if (cur.status === "cancelled") return { ok: false, error: "الكتاب ملغى — أصدر كتاباً جديداً بدلاً منه" };
    await query(
      `update authorization_letters set letter_no=coalesce(nullif($1,''), letter_no), letter_date=$2, recipient=$3, authorized_name=$4,
              authorized_id=$5, authorized_title=$6, materials=$7, notes=$8, items=$9::jsonb, valid_from=$10, valid_to=$11, from_gov=$12,
              to_gov=$13, destination=$14, purpose=$15, phone=$16, driver=$17, vehicle=$18, plate=$19 where id=$20`,
      [...vals, id]
    );
    saved = id;
  } else {
    const r = await queryOne<{ id: string }>(
      `insert into authorization_letters (${COLS}, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning id`,
      [...vals, u.id]
    );
    saved = r!.id;
  }
  await logAudit("letter.saved", "letter", saved, { recipient, name });
  revalidatePath("/authorizations");
  return { ok: true, id: saved };
}

/** Cancel a letter: it stays on record and prints with «ملغى» across the page. */
export async function cancelLetter(id: string): Promise<{ ok: boolean }> {
  if (!(await requireRole("sales"))) return { ok: false };
  await ensurePanel();
  await query(`update authorization_letters set status = 'cancelled', cancelled_at = now() where id = $1 and status <> 'cancelled'`, [id]);
  await logAudit("letter.cancelled", "letter", id);
  revalidatePath("/authorizations");
  return { ok: true };
}

/** Issue it again: a new number, today, valid for as long as the first one was. */
export async function reissueLetter(id: string): Promise<{ ok: boolean; id?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false };
  await ensurePanel();
  const old = await queryOne<{ valid_from: string | null; valid_to: string | null }>(`select valid_from, valid_to from authorization_letters where id = $1`, [id]);
  if (!old) return { ok: false };
  const date = today();
  const v = reissuedValidity(old, date, (await getPanelPrefs()).letterValidDays);
  const n = await queryOne<{ n: string }>(`select nextval('letter_no_seq')::text as n`);
  const r = await queryOne<{ id: string }>(
    `insert into authorization_letters (${COLS}, created_by)
     select $2, $3, recipient, authorized_name, authorized_id, authorized_title, materials, notes,
            items, $4, $5, from_gov, to_gov, destination, purpose, phone, driver, vehicle, plate, $6
       from authorization_letters where id = $1 returning id`,
    [id, `${date.slice(0, 4)}/${n?.n ?? "1"}`, date, v.valid_from, v.valid_to, u.id]
  );
  await logAudit("letter.reissued", "letter", r!.id, { from: id });
  revalidatePath("/authorizations");
  return { ok: true, id: r!.id };
}

export async function deleteLetter(id: string): Promise<void> {
  if (!(await requireRole("sales"))) return;
  await query(`delete from authorization_letters where id = $1`, [id]);
  revalidatePath("/authorizations");
}
