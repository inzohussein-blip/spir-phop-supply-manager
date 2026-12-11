"use server";

import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";
import { logAudit } from "@/lib/audit";
import { recordEdit, snapshot } from "@/lib/panel/history";

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

/** Add a lab, or update it when `id` is sent. */
export async function saveLab(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const u = await requireRole("sales");
  if (!u) return { ok: false, error: "لا تملك الصلاحية" };
  const id = t(formData, "id", 40);
  const name = t(formData, "name", 120);
  if (!name) return { ok: false, error: "اسم المختبر مطلوب" };
  const vals = [
    name,
    t(formData, "owner_name", 120) || null,
    t(formData, "phone", 40) || null,
    t(formData, "city", 80) || null,
    t(formData, "address", 200) || null,
    formData.get("is_active") !== "0",
    t(formData, "notes", 500) || null,
  ];
  if (id) {
    const before = await snapshot("lab", id).catch(() => null);
    await query(
      `update labs set name=$1, owner_name=$2, phone=$3, city=$4, address=$5, is_active=$6, notes=$7 where id=$8`,
      [...vals, id]
    );
    await recordEdit("lab", id, before, u.id).catch(() => undefined);
    await logAudit("lab.updated", "lab", id, { name });
  } else {
    await query(
      `insert into labs (name, owner_name, phone, city, address, is_active, notes) values ($1,$2,$3,$4,$5,$6,$7)`,
      vals
    );
    await logAudit("lab.created", "lab", null, { name });
  }
  revalidatePath("/labs");
  return { ok: true };
}

export async function setLabActive(id: string, active: boolean): Promise<void> {
  if (!(await requireRole("sales"))) return;
  await query(`update labs set is_active = $1 where id = $2`, [active, id]);
  revalidatePath("/labs");
}

/** Remove a lab. Its invoices stay (they keep the lab's name). */
export async function deleteLab(id: string): Promise<void> {
  if (!(await requireRole())) return;
  await query(`delete from labs where id = $1`, [id]);
  await logAudit("lab.deleted", "lab", id);
  revalidatePath("/labs");
}
