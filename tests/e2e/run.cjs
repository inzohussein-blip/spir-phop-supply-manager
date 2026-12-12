// Runs the browser tests against a running server:  node tests/e2e/run.cjs plain | codes
//   plain — company codes switched off (stations, documents, pages, the admin panel)
//   codes — server started with LICENSE_ADMIN_PASSWORD, AUTH_SECRET and a fresh database (company codes,
//           company databases for sync and for the admin panel)
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const SUITES = {
  plain: ['offline.routes.cjs', 'offline.first.cjs', 'station.entry.cjs', 'station.board.cjs', 'station.printopts.cjs', 'print.paper.cjs', 'pdf.layout.cjs', 'station.receipts.cjs', 'station.storage.cjs', 'station.offline.cjs', 'station.outage.cjs', 'station.cachefirst.cjs', 'station.daily.cjs', 'station.options.cjs', 'station.upgrade.cjs', 'station.money.cjs', 'station.stock.cjs', 'station.lots.cjs', 'stations.purchase.cjs', 'purchase.look.cjs', 'orders.flow.cjs', 'orders.extras.cjs', 'stations.flows.cjs', 'guide.flows.cjs', 'pages.crawl.cjs', 'admin.crawl.cjs', 'admin.money.cjs', 'admin.extras.cjs', 'admin.finance.cjs', 'admin.purchasing.cjs', 'admin.operations.cjs', 'admin.control.cjs', 'admin.insights.cjs', 'admin.history.cjs', 'admin.stock.cjs', 'admin.forecast.cjs', 'admin.reprole.cjs', 'sync.file.cjs', 'sync.hub.cjs', 'sync.phone.cjs', 'sync.direct.cjs', 'sync.pace.cjs', 'stations.settings.cjs', 'stations.reset.cjs', 'reps.station.cjs', 'about.station.cjs', 'ui.new.cjs', 'accounts.figures.cjs', 'station.lines2.cjs', 'sync.supabase.cjs', 'continuity.move.cjs', 'reps.local.cjs', 'sync.backup.cjs', 'admin.printopts.cjs'],
  codes: ['codes.core.cjs', 'codes.manager.cjs', 'codes.2fa.cjs', 'codes.offline.cjs', 'codes.sync.cjs', 'codes.companysync.cjs', 'codes.reps.cjs', 'codes.reps.field.cjs', 'codes.pins.cjs', 'codes.admindb.cjs', 'codes.features.cjs', 'codes.continuity.cjs'],
};
// A file that hangs is stopped and counted as failed, so the other files still run.
const LIMIT_MIN = 10;
const mode = process.argv[2] || 'plain';
if (!SUITES[mode]) { console.error(`unknown mode "${mode}" — use: ${Object.keys(SUITES).join(' | ')}`); process.exit(2); }
let failed = 0;
for (const f of SUITES[mode]) {
  console.log(`\n── ${f}`);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit', timeout: LIMIT_MIN * 60_000, killSignal: 'SIGKILL' });
  if (r.error && r.error.code === 'ETIMEDOUT') console.log(`FAIL ${f} stopped after ${LIMIT_MIN} minutes`);
  if (r.status !== 0) failed++;
}
console.log(`\n${mode}: ${SUITES[mode].length - failed} of ${SUITES[mode].length} suites passed`);
process.exit(failed ? 1 : 0);
