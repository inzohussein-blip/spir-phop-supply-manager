"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyCredentials } from "@/lib/auth/current-user";
import { createSession, destroySession } from "@/lib/auth/session";
import { queryOne } from "@/lib/db";
import { labTarget } from "@/lib/db/lab";

export async function loginAction(
  _prev: { error?: string } | undefined,
  formData: FormData
): Promise<{ error?: string }> {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  if (!username || !password) {
    return { error: "يرجى إدخال اسم المستخدم وكلمة المرور" };
  }
  // Lab codes on: a sign-in belongs to a company (its code's cookie). Without one — a server action
  // called from outside the panel — the site's own database is never signed in to.
  const { licensingEnabled } = await import("@/lib/license/env");
  if (licensingEnabled() && !(await labTarget().catch(() => null))) return { error: "لوحة الإدارة تُفتح من جهاز مفعّل برمز شركتك" };
  // Wrong passwords are limited per address and company: 10 in 10 minutes.
  const { attemptsBlocked, noteAttempt, clearAttempts } = await import("@/lib/license/server");
  const { ipOf } = await import("@/lib/license/owner");
  const who = `${ipOf(await headers())}|${(await labTarget().catch(() => null))?.lid ?? "main"}`;
  if (await attemptsBlocked("login", who, 10)) return { error: "محاولات كثيرة خاطئة — انتظر 10 دقائق ثم حاول مجدداً" };
  const user = await verifyCredentials(username, password);
  if (!user) {
    await noteAttempt("login", who);
    return { error: "بيانات الدخول غير صحيحة" };
  }
  await clearAttempts("login", who);
  await createSession(user);
  redirect(user.role === "rep" ? "/rep" : "/");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

/** A lab's own database (or its section of the site's) with no accounts yet: the lab creates its
 *  first admin at the sign-in page. Only for a device whose lab code opens the panel. */
export async function firstRunNeeded(): Promise<boolean> {
  try {
    const t = await labTarget();
    if (!t?.where) return false;
    return (await queryOne<{ n: number }>(`select count(*)::int as n from app_users`))?.n === 0;
  } catch {
    return false;
  }
}

export async function firstRunAction(
  _prev: { error?: string } | undefined,
  formData: FormData
): Promise<{ error?: string }> {
  const username = String(formData.get("username") || "").trim();
  const full_name = String(formData.get("full_name") || "").trim().slice(0, 80) || "مدير الشركة";
  const password = String(formData.get("password") || "");
  if (password !== String(formData.get("again") || "")) return { error: "كلمتا المرور غير متطابقتين" };
  if (!/^[\p{L}\p{N}._-]{2,40}$/u.test(username) || password.length < 6) {
    return { error: "اسم المستخدم (حرفان على الأقل، بلا مسافات) وكلمة المرور (6 أحرف على الأقل)" };
  }
  if (!(await firstRunNeeded())) return { error: "هذه القاعدة فيها حسابات — سجّل الدخول" };
  const user = await queryOne<{ id: string; username: string; full_name: string; role: string }>(
    `insert into app_users (username, password_hash, full_name, role)
     select $1, crypt($2, gen_salt('bf')), $3, 'admin'
      where not exists (select 1 from app_users)
     returning id, username, full_name, role`,
    [username, password, full_name]
  );
  if (!user) return { error: "هذه القاعدة فيها حسابات — سجّل الدخول" };
  await createSession(user);
  redirect(user.role === "rep" ? "/rep" : "/");
}
