// Stock features and the links between the stations: batches sold first-expiring-first, purchases
// received into the sales stock (weighted cost; deleted → taken back), reorder → an order that is
// received, stocktake, the trash emptying itself, the day's dashboard, the authorization letter
// drawing on stock and suppliers, and one full backup restoring every station in a clean browser.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo, boardSale, nav } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const fresh = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const p = await fresh();
  await sellTo(p, 'مختبر المخزن'); // Test Kit: 500 in stock (no batch), 1 sold → 499
  const itemId = (await kv(p, 'station.items.v1'))[0].id;
  const qty = async () => (await kv(p, 'station.items.v1')).find((i) => i.id === itemId).quantity;

  // ── Batches: B expires before A → sold first ──
  await nav(p, '/store/inventory'); await p.waitForSelector('tr[data-item="Test Kit"]');
  const recv = async (lot, expiry, n) => {
    const r = p.locator('tr[data-item="Test Kit"]');
    await r.locator('input[aria-label="دفعة Test Kit"]').fill(lot);
    await r.locator('input[aria-label="انتهاء دفعة Test Kit"]').fill(expiry);
    await r.locator('input[aria-label="استلام Test Kit"]').fill(String(n));
    await r.locator('input[aria-label="استلام Test Kit"]').press('Enter'); await p.waitForTimeout(400);
  };
  await recv('LOT-A', '2028-06-30', 10);
  await recv('LOT-B', '2027-01-31', 5);
  ok((await kv(p, 'station.lots.v1')).length === 2 && (await qty()) === 514, 'two batches received (499 + 15)');
  ok((await p.getByTestId('item-lots').innerText()).includes('LOT-B'), 'the stock page lists the batches');
  // Stock without a batch goes after the batches: take the plain stock out of the way first.
  const moves = await kv(p, 'station.moves.v1');
  await kvPut(p, 'station.moves.v1', [...moves, { id: 'clear-plain', itemId, qty: -499, kind: 'adjust', note: 'test', at: Date.now() }]);
  await kvPut(p, 'station.items.v1', (await kv(p, 'station.items.v1')).map((i) => (i.id === itemId ? { ...i, quantity: 15 } : i)));
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), invoiceLots: true }); // the expiry/lot columns are off by default
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await boardSale(p, 'مختبر المخزن', [{ item: 'Test Kit', qty: 7 }]);
  const sale = (await kv(p, 'station.sales.v1')).at(-1);
  const lots = sale.lines[0].lots || [];
  ok(lots.length === 2 && lots[0].lot === 'LOT-B' && lots[0].qty === 5 && lots[1].lot === 'LOT-A' && lots[1].qty === 2, 'first expiring first: 5 from LOT-B, then 2 from LOT-A');
  const lotRow = await p.locator('[data-testid="board-preview"] [data-testid="invoice-lines"] tbody tr').first().innerText();
  ok(lotRow.includes('LOT-B') && lotRow.indexOf('LOT-B') < lotRow.indexOf('LOT-A'), 'the invoice prints the batches in their own «اللوت» column');

  // ── Purchase linked to the stock (weighted cost), then deleted ──
  await p.goto(B + '/store/suppliers'); await p.waitForTimeout(1200);
  await p.locator('label:has-text("الاسم *") input').fill('مورّد المخزن'); await p.locator('button:has-text("إضافة")').last().click(); await p.waitForTimeout(400);
  ok(((await kv(p, 'purchasing.suppliers.v1')) || []).length === 1, 'a supplier added in purchasing');
  // The purchase form: supplier, then device · material · quantity · expiry · lot · unit price (the
  // material is matched in the shared stock by device and name).
  await p.goto(B + '/store'); await p.waitForSelector('[data-testid="purchase-form"]');
  await p.fill('input[aria-label="اسم المورّد"]', 'مورّد المخزن');
  await p.fill('input[aria-label="جهاز السطر 1"]', 'Test Device'); await p.fill('input[aria-label="مادة السطر 1"]', 'Test Kit');
  await p.fill('input[aria-label="عدد السطر 1"]', '10'); await p.fill('input[aria-label="سعر السطر 1"]', '80000');
  await p.fill('input[aria-label="لوت السطر 1"]', 'LOT-P'); await p.fill('input[aria-label="إكسباير السطر 1"]', '2029-01-01');
  const before = (await kv(p, 'station.items.v1')).find((i) => i.id === itemId);
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(600);
  const after = (await kv(p, 'station.items.v1')).find((i) => i.id === itemId);
  const expCost = Math.round((before.quantity * before.cost + 10 * 80000) / (before.quantity + 10));
  ok(after.quantity === before.quantity + 10 && after.cost === expCost, `the purchase entered the sales stock (${after.quantity}), cost averaged to ${after.cost}`);
  // One page: the stock list with its prices, and the purchases log beside it.
  await p.click('[data-testid="view-stock"]');
  ok((await p.locator('[data-testid="stock-list"] tr[data-item="Test Kit"]').innerText()).includes(String(after.quantity)), 'the merged page lists the stock with the new balance');
  await p.click('[data-testid="view-purchases"]');
  ok((await p.getByTestId('purchases-log').innerText()).includes('دخلت المخزن'), 'purchasing shows it went into the stock');
  await p.getByTestId('purchases-log').locator('tr', { hasText: 'Test Kit' }).first().locator('button:has(svg)').last().click(); await p.waitForTimeout(500);
  ok((await qty()) === before.quantity, 'deleting the purchase takes its stock back out');

  // ── Reorder → order in purchasing → received ──
  await kvPut(p, 'station.items.v1', (await kv(p, 'station.items.v1')).map((i) => (i.id === itemId ? { ...i, min_qty: 50 } : i)));
  await p.goto(B + '/store/reorder'); await p.waitForSelector('[data-testid="reorder-group"]');
  const q0 = await qty();
  await p.locator('[data-testid="reorder-group"]').first().locator('input[aria-label="كمية Test Kit"]').fill('40');
  await p.locator('[data-testid="reorder-group"]').first().getByTestId('reorder-send').click(); await p.waitForTimeout(400);
  const ordered = (await kv(p, 'purchasing.purchases.v1')).find((x) => x.ordered);
  ok(ordered && ordered.items[0].itemId === itemId && ordered.items[0].qty === 40, 'reorder sent an order to purchasing (40)');
  ok((await qty()) === q0, 'an order is not in stock yet');
  await p.goto(B + '/store'); await p.waitForSelector('[data-testid="purchase-receive"]');
  await p.click('[data-testid="purchase-receive"]'); await p.waitForTimeout(500);
  ok((await qty()) === q0 + 40, 'received: the 40 entered the stock');

  // ── Stocktake: count 3 less → an adjustment ──
  await p.goto(B + '/store/stocktake'); await p.waitForSelector('[data-testid="count-list"] tr[data-item="Test Kit"]');
  const cRow = p.locator('tr[data-item="Test Kit"]').first();
  const sys = Number((await cRow.getByTestId('count-system').innerText()).trim().split(' ')[0]);
  await cRow.locator('input').fill(String(sys - 3));
  const q1 = await qty();
  await p.click('[data-testid="count-save"]'); await p.waitForTimeout(500);
  ok((await kv(p, 'station.counts.v1')).length === 1 && (await qty()) === q1 - 3, 'the stocktake wrote the difference (−3)');
  ok((await p.locator('#doc-sheet').innerText()).includes('محضر جرد'), 'and prints its record');

  // ── Trash empties itself after the days in Settings ──
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="sales-list"]');
  const last = (await kv(p, 'station.sales.v1')).at(-1);
  await p.locator('tr', { hasText: last.sale_ref }).locator('input[type=checkbox]').check();
  await p.click('[data-testid="sales-delete-selected"]'); await p.waitForTimeout(500);
  const trash = await kv(p, 'station.trash.v1');
  await kvPut(p, 'station.trash.v1', trash.map((x) => ({ ...x, deleted_at: Date.now() - 40 * 86400000 })));
  await p.goto(B + '/station/trash'); await p.waitForSelector('[data-testid="trash-list"]'); await p.waitForTimeout(300);
  ok(((await kv(p, 'station.trash.v1')) || []).length === 0, 'an invoice 40 days in the trash was deleted (30 days in Settings)');

  // ── The day's dashboard ──
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-today"]');
  ok((await p.getByTestId('dash-today').innerText()).includes('الفواتير') && await p.getByTestId('dash-attention').count() === 1, 'the board shows the day and «يحتاج انتباهك»');
  ok(await p.getByTestId('dash-kpis').count() === 1 && await p.getByTestId('dash-shortcuts').count() === 1 && await p.getByTestId('dash-trend').count() === 0 && await p.getByTestId('dash-low').count() === 0, 'the lighter board: the month, shortcuts — the rest only when chosen');
  ok((await p.getByTestId('dash-kpis').innerText()).includes('صافي مبيعات الشهر'), 'the month\'s net sales on the board');
  await p.goto(B + '/station/today'); await p.waitForURL((u) => u.pathname === '/accounts', { timeout: 15000 }).catch(() => {});
  ok(new URL(p.url()).pathname === '/accounts', 'the old «لوحة اليوم» link opens the general board');
  await p.goto(B + '/stats'); await p.waitForURL(/\/accounts\/stats$/, { timeout: 15000 }).catch(() => {});
  ok(new URL(p.url()).pathname === '/accounts/stats', 'the old statistics link opens them in «الحسابات والإحصائيات»');
  await p.goto(B + '/accounts/settings#board'); await p.waitForSelector('[data-testid="board-prefs"]');
  await p.check('[data-testid="board-prefs"] input[aria-label="مبيعات آخر 14 يوماً"]'); await p.waitForTimeout(300);
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-today"]');
  ok(await p.getByTestId('dash-trend').count() === 1, 'a board part switched on from the station\'s settings');
  await p.goto(B + '/accounts/settings#board'); await p.waitForSelector('[data-testid="board-prefs"]');
  await p.uncheck('[data-testid="board-prefs"] input[aria-label="مبيعات آخر 14 يوماً"]'); await p.waitForTimeout(300);
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-today"]');
  ok(await p.getByTestId('dash-trend').count() === 0 && await p.getByTestId('dash-kpis').count() === 1, 'and off again');

  // ── The letter draws on the stock, suppliers and staff ──
  await p.goto(B + '/station/letters/new'); await p.waitForSelector('[data-testid="letter-form"]');
  await p.fill('input[aria-label="المادة 1"]', 'Test Kit');
  ok(await p.locator('datalist#letter-picks option[value="Test Kit"]').count() === 1 && (await p.locator('#doc-sheet').innerText()).includes('Test Kit')
    && await p.locator('datalist#letter-recipients option[value="مورّد المخزن"]').count() === 1, 'items from the stock, recipients from purchasing');

  // ── One full backup → a clean browser gets every station back ──
  await p.goto(B + '/station/letters/new'); await p.waitForSelector('[data-testid="letter-form"]');
  await p.fill('[data-testid="letter-form"] input[name=recipient]', 'مذخر النسخة'); await p.fill('[data-testid="letter-form"] input[name=authorized_name]', 'مخوّل النسخة');
  await p.click('[data-testid="letter-form"] button:has-text("حفظ")'); await p.waitForURL(/\/letters\/view\//);
  await p.goto(B + '/sync/backup'); await p.waitForSelector('[data-testid="auto-backup"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="full-export"]')]);
  const file = await dl.path();
  const q = await fresh();
  await q.goto(B + '/sync/backup'); await q.waitForSelector('[data-testid="auto-backup"]');
  await q.setInputFiles('input[aria-label="ملف النسخة الكاملة"]', file); await q.waitForTimeout(3000);
  ok(((await kv(q, 'station.sales.v1')) || []).length === 1 && ((await kv(q, 'letters.letters.v1')) || []).length === 1 && ((await kv(q, 'purchasing.suppliers.v1')) || []).length === 1, 'the full backup restored sales, letters and purchasing');
  ok(((await kv(q, 'station.lots.v1')) || []).length === 3 && ((await kv(q, 'station.counts.v1')) || []).length === 1, 'with the batches and the stocktake');

  // ── Automatic backup: «تنزيل تلقائي» downloads at once when due ──
  await q.click('[data-testid="auto-download"]');
  const [dl2] = await Promise.all([q.waitForEvent('download'), q.getByRole('button', { name: /نسخ الآن/ }).click()]);
  ok(/^spir-backup-.*\.json$/.test(dl2.suggestedFilename()) && ((await kv(q, 'station.autoBackup.v1')) || {}).lastAt > 0, 'automatic backup: made and remembered');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
