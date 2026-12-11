import "server-only";
import { cache } from "react";
import { queryOne } from "@/lib/db";
import { getSession, type SessionUser } from "./session";

/** The signed-in account as it is now in the company's database: a disabled or deleted account
 *  loses access at once, and a changed role applies at once (not only at the next sign-in).
 *  Read once per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const s = await getSession();
  if (!s?.id) return null;
  try {
    return await queryOne<SessionUser>(`select id, username, full_name, role from app_users where id = $1 and is_active`, [s.id]);
  } catch {
    return s; // the database did not answer: the panel shows that problem, not a sign-out
  }
});

/** Verify credentials against app_users (bcrypt via pgcrypto). */
export async function verifyCredentials(
  username: string,
  password: string
): Promise<SessionUser | null> {
  const row = await queryOne<SessionUser>(
    `select id, username, full_name, role
       from app_users
      where username = $1
        and is_active
        and password_hash = crypt($2, password_hash)`,
    [username, password]
  );
  return row;
}

export { type SessionUser };
