import "server-only";
import fs from "node:fs";
import path from "node:path";
import { tx } from "@/lib/db";

/**
 * The admin panel's newer tables and columns (migration 0025 — credit invoices, payments, the
 * trash), applied on first use to whatever database the request works on: a database made
 * before them (the site's own, or a lab's) picks them up with no manual step. The file only
 * holds statements that can run again safely.
 */
const FILES = ["0025_panel_money.sql", "0026_panel_sales_extras.sql", "0027_panel_stock_service.sql", "0028_panel_rep_orders.sql", "0029_panel_letters.sql", "0030_panel_rep_role.sql", "0032_panel_finance.sql", "0033_panel_purchasing.sql", "0034_panel_operations.sql", "0035_panel_control.sql", "0036_panel_history.sql"];
const done = new Map<string, Promise<void>>();

export async function ensurePanel(): Promise<void> {
  const { labTarget } = await import("@/lib/db/lab");
  const t = await labTarget();
  const key = t ? t.key : "main";
  let p = done.get(key);
  if (!p) {
    p = tx(async (c) => {
      for (const f of FILES) await c.exec(fs.readFileSync(path.join(process.cwd(), "supabase", "migrations", f), "utf8"));
    }).catch((e) => { done.delete(key); throw e; });
    done.set(key, p);
  }
  return p;
}
