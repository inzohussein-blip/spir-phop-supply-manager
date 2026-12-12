// Data survives updates: records saved by an older version (without the newer fields) open on
// every page; an update (new offline copy: old caches and worker gone) keeps every record; an
// older backup restores without erasing the newer kinds of data; a stock movement that arrives
// from another device moves the balance.
const { B, ok, launch, done, kv, kvPut, resetLocal } = require('./lib.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // ── What an older version saved: no ledger / minimum / expiry on items, no rep on sales ──
  const now = Date.now();
  const old = {
    'station.labs.v1': [{ id: 'lab1', name: 'زبون قديم', phone: '07701112233', is_active: true, created_at: now }],
    'station.devices.v1': [{ id: 'dev1', name: 'Old Device' }],
    'station.items.v1': [
      { id: 'it1', name: 'Kit With History', deviceId: 'dev1', price: 100000, discount_pct: 0, cost: 60000, quantity: 38, unit: 'قطعة', is_active: true },
      { id: 'it2', name: 'Kit Without History', deviceId: 'dev1', price: 50000, discount_pct: 0, cost: 30000, quantity: 25, unit: 'قطعة', is_active: true },
    ],
    'station.moves.v1': [
      { id: 'm1', itemId: 'it1', qty: 40, kind: 'in', note: 'رصيد افتتاحي', at: now - 5000 },
      { id: 'm2', itemId: 'it1', qty: -2, kind: 'sale', saleId: 's1', at: now - 4000 },
    ],
    'station.sales.v1': [{
      id: 's1', sale_no: 1001, sale_ref: '1001', sale_date: '2026-09-01', lab_id: 'lab1', lab_name: 'زبون قديم',
      gross_total: 200000, discount_total: 0, free_value: 0, net_total: 200000, cost_total: 120000, status: 'done', notes: null, created_at: now - 4000,
      lines: [{ item_id: 'it1', item_name: 'Kit With History', device_name: 'Old Device', device_kind: null, qty: 2, unit_price: 100000, discount_pct: 0, is_free: false, line_gross: 200000, line_discount: 0, line_total: 200000, unit_cost: 60000, note: null }],
    }],
    'station.counter.v1': 1001,
  };
  for (const [k, v] of Object.entries(old)) await kvPut(p, k, v);
  const pages = ['/station', '/station/sales', '/station/labs', '/station/items', '/store/inventory', '/station/trash', '/station/settings', '/station/invoice/s1', '/station?edit=s1', '/accounts', '/accounts/report', '/accounts/stats', '/guide/device/g-xn350'];
  let bad = 0;
  for (const r of pages) {
    const before = errs.length;
    await p.goto(B + r, { waitUntil: 'networkidle' }); await p.waitForTimeout(300);
    if (errs.length > before) { bad++; console.log('  ', r, errs.slice(before).join(' | ')); }
  }
  ok(bad === 0, `older data opens on ${pages.length} pages without errors`);
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="sales-list"] td:has-text("زبون قديم")');
  ok(true, 'the older invoice is listed');
  const items = await kv(p, 'station.items.v1');
  ok(items[0].ledger === true && items[0].quantity === 38, 'an item whose history adds up is adopted (balance unchanged)');
  ok(!items[1].ledger && items[1].quantity === 25, 'an item without a full history keeps its balance as it is');

  // ── An update: the offline copy is replaced (old caches and worker gone) — the data stays ──
  const snapshot = async () => JSON.stringify(await Promise.all(['station.labs.v1', 'station.items.v1', 'station.moves.v1', 'station.sales.v1'].map((k) => kv(p, k))));
  const before = await snapshot();
  await p.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  });
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  ok((await snapshot()) === before, 'after an update every record is still there, unchanged');

  // ── A new sale after the update continues the numbering ──
  await p.fill('[data-testid="board-lab"]', 'زبون قديم');
  await p.fill('[data-testid="board-search"]', 'Kit With History');
  await p.locator('[data-testid="board-item"][data-name="Kit With History"]').click();
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/);
  const sales = await kv(p, 'station.sales.v1');
  ok(sales.length === 2 && sales[1].sale_no === 1002 && (await kv(p, 'station.items.v1'))[0].quantity === 37, 'a new invoice after the update: no. 1002, stock 37');

  // ── A movement that came from another device (sync): the balance follows the history ──
  const moves = await kv(p, 'station.moves.v1');
  await kvPut(p, 'station.moves.v1', [...moves, { id: 'remote1', itemId: 'it1', qty: -3, kind: 'sale', saleId: 'other-device', at: Date.now() }]);
  await p.goto(B + '/store/inventory'); await p.waitForSelector('tr[data-item="Kit With History"]'); await p.waitForTimeout(400);
  ok((await kv(p, 'station.items.v1'))[0].quantity === 34, 'a sale from another device lowers the balance (37 − 3), none lost');

  // ── An older backup (no «keys» in the file) keeps the newer data it did not know about ──
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="prefs-reps"]');
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب باقٍ'); await p.click('[data-testid="prefs-reps"] button:has-text("إضافة")'); await p.waitForTimeout(300);
  const file = path.join(os.tmpdir(), `old-station-backup-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify({ app: 'spir-supply-station', version: 1, at: now, data: Object.fromEntries(Object.entries(old).map(([k, v]) => [k, JSON.stringify(v)])) }));
  await p.setInputFiles('input[type=file][aria-label="ملف النسخة الاحتياطية"]', file);
  await p.waitForURL(/\/station\/settings/); await p.waitForTimeout(2500);
  ok((await kv(p, 'station.sales.v1')).length === 1, 'the backup replaced the invoices');
  ok(((await kv(p, 'station.prefs.v1')) || {}).reps?.includes('مندوب باقٍ'), 'the station options it did not know about are kept');
  fs.rmSync(file, { force: true });

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
