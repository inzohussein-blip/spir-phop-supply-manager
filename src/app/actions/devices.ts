"use server";

import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { requireRole } from "@/lib/auth/guard";

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

/** Add a device, or update it when `id` is sent. */
export async function saveDevice(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireRole("sales"))) return { ok: false, error: "لا تملك الصلاحية" };
  const id = t(formData, "id", 40);
  const name = t(formData, "name", 120);
  if (!name) return { ok: false, error: "اسم الجهاز مطلوب" };
  const kind = t(formData, "kind", 120) || null;
  const notes = t(formData, "notes", 300) || null;
  try {
    if (id) await query(`update devices set name=$1, kind=$2, notes=$3 where id=$4`, [name, kind, notes, id]);
    else await query(`insert into devices (name, kind, notes) values ($1,$2,$3)`, [name, kind, notes]);
  } catch {
    return { ok: false, error: "يوجد جهاز بهذا الاسم" };
  }
  revalidatePath("/devices");
  revalidatePath("/inventory");
  return { ok: true };
}

/** Remove a device; its items stay, without a device. */
export async function deleteDevice(id: string): Promise<void> {
  if (!(await requireRole("sales"))) return;
  await query(`delete from devices where id = $1`, [id]);
  revalidatePath("/devices");
  revalidatePath("/inventory");
}
