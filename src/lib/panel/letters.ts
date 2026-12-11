import "server-only";
import { query, queryOne } from "@/lib/db";
import type { LetterData } from "@/components/docs/LetterDoc";
import { ensurePanel } from "./schema";

const SELECT = `select id, letter_no, letter_date, recipient, authorized_name, authorized_id, authorized_title, materials, notes,
  items, valid_from, valid_to, from_gov, to_gov, destination, purpose, phone, driver, vehicle, plate, status from authorization_letters`;

export type PanelLetter = LetterData & { id: string };

export async function panelLetter(id: string): Promise<PanelLetter | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await ensurePanel();
  return queryOne<PanelLetter>(`${SELECT} where id = $1`, [id]);
}
export async function panelLetters(limit = 500): Promise<PanelLetter[]> {
  await ensurePanel();
  return query<PanelLetter>(`${SELECT} order by letter_date desc, created_at desc limit ${Math.max(1, Math.min(2000, limit))}`);
}
/** Items and installed devices to pick for a letter's lines (devices with their serial numbers). */
export async function letterPicks(): Promise<{ label: string; serial?: string | null; unit?: string | null }[]> {
  await ensurePanel();
  const [items, units] = await Promise.all([
    query<{ name: string }>(`select name from items where is_active order by name limit 1000`),
    query<{ model: string; serial: string; lab: string }>(`select u.model, u.serial, l.name as lab from lab_units u join labs l on l.id = u.lab_id where u.active order by u.model limit 1000`),
  ]);
  return [...items.map((i) => ({ label: i.name, unit: "كت" })), ...units.map((u) => ({ label: `${u.model} — ${u.lab}`, serial: u.serial || null, unit: "جهاز" }))];
}
