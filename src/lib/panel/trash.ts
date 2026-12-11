import "server-only";
import { query } from "@/lib/db";
import { ensurePanel } from "./schema";
import { getPanelPrefs } from "./prefs";

/** Invoices in the trash longer than Settings → «التفريغ التلقائي» are deleted for good (run when
 *  the trash is opened; not a server action, so nobody can call it from outside). */
export async function purgeExpiredTrash(): Promise<number> {
  await ensurePanel();
  const days = (await getPanelPrefs()).trashDays;
  if (!days) return 0;
  const gone = await query(`delete from sales where status = 'deleted' and deleted_at < now() - ($1::int * interval '1 day') returning id`, [days]);
  return gone.length;
}
