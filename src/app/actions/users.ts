"use server";

import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { logAudit } from "@/lib/audit";
import { ensurePanel } from "@/lib/panel/schema";

const ROLES = ["admin", "sales", "accountant", "rep"];

async function requireAdmin(): Promise<boolean> {
  const u = await getCurrentUser();
  return u?.role === "admin";
}

export async function createUser(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const full_name = String(formData.get("full_name") || "").trim();
  const role = String(formData.get("role") || "sales");
  if (!username || !password || !full_name || !ROLES.includes(role)) return;
  await ensurePanel(); // the «مندوب» role (0030)
  await query(
    `insert into app_users (username, password_hash, full_name, role)
     values ($1, crypt($2, gen_salt('bf')), $3, $4)
     on conflict (username) do nothing`,
    [username, password, full_name, role]
  );
  await logAudit("user.created", "user", null, { username, role });
  revalidatePath("/users");
}

export async function setUserRole(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const id = String(formData.get("user_id") || "");
  const role = String(formData.get("role") || "");
  if (!id || !ROLES.includes(role)) return;
  await ensurePanel();
  await query(`update app_users set role = $1 where id = $2`, [role, id]);
  await logAudit("user.role", "user", id, { role });
  revalidatePath("/users");
}

export async function setUserActive(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const id = String(formData.get("user_id") || "");
  const active = formData.get("active") === "1";
  if (!id) return;
  await query(`update app_users set is_active = $1 where id = $2`, [active, id]);
  revalidatePath("/users");
}

/** A user's limits: the most discount an invoice may carry (empty: none), returns, and selling past
 *  a lab's credit limit. What goes past them is sent to the admin in «الموافقات». */
export async function setUserLimits(formData: FormData): Promise<void> {
  if (!(await requireAdmin())) return;
  const id = String(formData.get("user_id") || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await ensurePanel();
  const raw = String(formData.get("max_discount") ?? "").trim();
  const max = raw === "" ? null : Math.min(100, Math.max(0, Number(raw) || 0));
  const canReturn = formData.get("can_return") === "on";
  const overLimit = formData.get("can_over_limit") === "on";
  await query(`update app_users set max_discount = $2, can_return = $3, can_over_limit = $4 where id = $1`, [id, max, canReturn, overLimit]);
  await logAudit("user.limits", "user", id, { max_discount: max, can_return: canReturn, can_over_limit: overLimit });
  revalidatePath("/users");
}
