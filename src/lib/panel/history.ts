import "server-only";
import { query, queryOne } from "@/lib/db";
import { ensurePanel } from "./schema";

/**
 * The history of edits (after spir-lab-manager): what each field of an item, a lab or a supplier
 * was and became. An edit is undone field by field — a field changed again since keeps its newer
 * value (and the undo says so).
 */
export type Entity = "item" | "lab" | "supplier";
type Row = Record<string, unknown>;

/** The fields followed per kind: the column, its label, and how it reads back. */
export const FIELDS: Record<Entity, { col: string; label: string }[]> = {
  item: [{ col: "name", label: "الاسم" }, { col: "device", label: "الجهاز" }, { col: "price", label: "السعر" }, { col: "discount_pct", label: "الخصم %" }, { col: "cost", label: "الكلفة" }, { col: "unit", label: "الوحدة" }, { col: "notes", label: "ملاحظات" }],
  lab: [{ col: "name", label: "الاسم" }, { col: "owner_name", label: "المسؤول" }, { col: "phone", label: "الهاتف" }, { col: "city", label: "العنوان" }, { col: "address", label: "تفاصيل العنوان" }, { col: "is_active", label: "نشط" }, { col: "notes", label: "ملاحظات" }],
  supplier: [{ col: "name", label: "الاسم" }, { col: "phone", label: "الهاتف" }, { col: "address", label: "العنوان" }, { col: "notes", label: "ملاحظات" }, { col: "opening_balance", label: "الرصيد السابق" }],
};
const SELECT: Record<Entity, string> = {
  item: `select i.name, d.name as device, i.price::float as price, i.discount_pct::float as discount_pct, i.cost::float as cost, i.unit, i.notes from items i left join devices d on d.id = i.device_id where i.id = $1`,
  lab: `select name, owner_name, phone, city, address, is_active, notes from labs where id = $1`,
  supplier: `select name, phone, address, notes, opening_balance::float as opening_balance from suppliers where id = $1`,
};
const norm = (v: unknown) => (v === undefined || v === "" ? null : typeof v === "number" ? Number(v) : v);
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

export async function snapshot(entity: Entity, id: string): Promise<Row | null> {
  await ensurePanel();
  return queryOne<Row>(SELECT[entity], [id]);
}

/** Keep what changed between two snapshots (nothing kept when nothing changed). */
export async function recordEdit(entity: Entity, id: string, before: Row | null, userId: string | null): Promise<void> {
  if (!before) return;
  const after = await snapshot(entity, id);
  if (!after) return;
  const changes: Record<string, [unknown, unknown]> = {};
  for (const f of FIELDS[entity]) if (!same(before[f.col], after[f.col])) changes[f.col] = [norm(before[f.col]), norm(after[f.col])];
  if (!Object.keys(changes).length) return;
  await query(`insert into edit_history (entity, entity_id, label, changes, by_user) values ($1,$2,$3,$4::jsonb,$5)`,
    [entity, id, String(after.name ?? before.name ?? ""), JSON.stringify(changes), userId]);
}

/** Put the fields of one edit back (those not changed again since). */
export async function undoEdit(historyId: string, userId: string): Promise<{ ok: boolean; error?: string; restored?: string[]; kept?: string[] }> {
  await ensurePanel();
  const h = await queryOne<{ id: string; entity: Entity; entity_id: string; changes: Record<string, [unknown, unknown]> | string; undone_at: string | null }>(
    `select id, entity, entity_id, changes, undone_at from edit_history where id = $1`, [historyId]);
  if (!h) return { ok: false, error: "غير موجود" };
  if (h.undone_at) return { ok: false, error: "تراجعتَ عنه من قبل" };
  const changes = typeof h.changes === "string" ? JSON.parse(h.changes) as Record<string, [unknown, unknown]> : h.changes;
  const now = await snapshot(h.entity, h.entity_id);
  if (!now) return { ok: false, error: "السجل لم يعد موجوداً" };
  const restored: string[] = [], kept: string[] = [];
  const sets: Row = {};
  const allowed = new Set(FIELDS[h.entity]?.map((f) => f.col) ?? []);
  for (const [col, [old, neu]] of Object.entries(changes)) {
    if (!allowed.has(col)) continue; // only the followed fields are ever written back
    if (same(now[col], neu)) { sets[col] = old; restored.push(col); } else kept.push(col);
  }
  if (!restored.length) return { ok: false, error: "كل الحقول تغيّرت بعده — لا شيء يُرجَع", kept };
  const table = h.entity === "item" ? "items" : h.entity === "lab" ? "labs" : "suppliers";
  if ("device" in sets) {
    const dn = String(sets.device ?? "").trim();
    sets.device_id = dn ? (await queryOne<{ id: string }>(`insert into devices (name) values ($1) on conflict (name) do update set name = excluded.name returning id`, [dn]))!.id : null;
    delete sets.device;
  }
  const cols = Object.keys(sets);
  try {
    await query(`update ${table} set ${cols.map((c, i) => `"${c}" = $${i + 2}`).join(", ")} where id = $1`, [h.entity_id, ...cols.map((c) => sets[c])]);
  } catch {
    return { ok: false, error: "تعذّر الإرجاع (ربما يتعارض الاسم مع سجل آخر)" };
  }
  await query(`update edit_history set undone_at = now(), undone_by = $2 where id = $1`, [h.id, userId]);
  return { ok: true, restored, kept };
}

export async function editHistory(entity = "") {
  await ensurePanel();
  return query<{ id: string; entity: Entity; entity_id: string; label: string; changes: Record<string, [unknown, unknown]>; at: string; undone_at: string | null; by_name: string | null; undone_name: string | null }>(
    `select h.id, h.entity, h.entity_id, h.label, h.changes, h.at::text, h.undone_at::text, u.full_name as by_name, x.full_name as undone_name
       from edit_history h left join app_users u on u.id = h.by_user left join app_users x on x.id = h.undone_by
      where ($1 = '' or h.entity = $1) order by h.at desc limit 300`, [entity]);
}
