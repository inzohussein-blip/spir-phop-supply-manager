// Can the local copy's database be opened? (scripts/start-local runs this before starting.)
//   node scripts/check-local-db.mjs <data dir>   → exit 0: fine (or no database yet), 1: damaged.
// A damaged one (the program killed while writing, a power cut) is then replaced by the latest
// backup in backups/, the damaged folder kept beside it.
import fs from "node:fs";

const dir = process.argv[2] || ".pglite-data";
if (!fs.existsSync(dir) || fs.readdirSync(dir).length === 0) process.exit(0);
const fail = (e) => { console.error(`قاعدة النسخة المحلية لا تُفتح: ${String((e && e.message) || e).slice(0, 200)}`); process.exit(1); };
process.on("uncaughtException", fail);
process.on("unhandledRejection", fail);
setTimeout(() => fail(new Error("timeout")), 120_000).unref();
try {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const db = await PGlite.create(dir, { extensions: { pgcrypto } });
  await db.query("select count(*) from information_schema.tables");
  await db.close();
  process.exit(0);
} catch (e) {
  fail(e);
}
