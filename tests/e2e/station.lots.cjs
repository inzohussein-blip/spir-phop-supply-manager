// Batches (lots) of the same kit: an existing lot entered with another expiry asks first, a sale
// warns before taking from an expired batch (Settings), a batch chosen by hand on the board, a
// batch written off («إتلاف») as a loss, the lot traced to the labs it reached, a GS1 barcode
// filling lot · expiry (and the kit once its code is known), and the sale's cost from its batch.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = [], dialogs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => { dialogs.push(d.message()); return d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept(); });
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الدفعات'); // Test Kit: 500 without a batch, 1 sold
  const kit = async () => (await kv(p, 'station.items.v1')).find((i) => i.name === 'Test Kit');
  const lotOf = async (name) => (await kv(p, 'station.lots.v1')).find((l) => l.lot === name);
  const balance = async (lotId) => (await kv(p, 'station.moves.v1')).filter((m) => m.lotId === lotId).reduce((a, m) => a + m.qty, 0);

  // ── Two batches of the same kit; the same lot again with another expiry asks first ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('tr[data-item="Test Kit"]');
  const recv = async (lot, expiry, n) => {
    const r = p.locator('[data-testid="stock-list"] tr[data-item="Test Kit"]');
    await r.locator('input[aria-label="دفعة Test Kit"]').fill(lot);
    await r.locator('input[aria-label="انتهاء دفعة Test Kit"]').fill(expiry);
    await r.locator('input[aria-label="استلام Test Kit"]').fill(String(n));
    await r.locator('input[aria-label="استلام Test Kit"]').press('Enter'); await p.waitForTimeout(400);
  };
  await recv('LOT-OLD', '2020-01-01', 2);
  await recv('LOT-A', '2028-06-30', 5);
  ok((await kv(p, 'station.lots.v1')).length === 2 && (await kit()).quantity === 506, 'two batches of one kit (499 + 2 + 5)');
  dialogs.length = 0;
  await recv('LOT-A', '2029-12-31', 1);
  ok(dialogs.some((m) => m.includes('موجود مسبقاً') && m.includes('2028-06-30')), 'the same lot with another expiry asks first');
  ok((await lotOf('LOT-A')).expiry === '2029-12-31' && (await kv(p, 'station.lots.v1')).length === 2 && (await balance((await lotOf('LOT-A')).id)) === 6, 'confirmed: its expiry updated, the quantity added to it (6)');

  // ── A sale warns before taking from an expired batch ──
  dialogs.length = 0;
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر الدفعات');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/, { timeout: 15000 });
  ok(dialogs.some((m) => m.includes('منتهية') && m.includes('LOT-OLD')), 'warned: the sale takes from an expired batch');
  ok((await kv(p, 'station.sales.v1')).at(-1).lines[0].lots[0].lot === 'LOT-OLD', 'saved after the warning (first expiring first)');

  // ── A batch chosen by hand ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر اليد');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  const line = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  await line.getByTestId('line-qty').fill('2');
  // The lot folds under the line's small triangle.
  ok(await line.getByTestId('line-lot').count() === 0, 'the lot is folded under the line');
  await line.getByTestId('line-more').click();
  await line.getByTestId('line-lot').selectOption((await lotOf('LOT-A')).id);
  dialogs.length = 0;
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/, { timeout: 15000 });
  const s2 = (await kv(p, 'station.sales.v1')).at(-1);
  ok(s2.lines[0].lots.length === 1 && s2.lines[0].lots[0].lot === 'LOT-A' && s2.lines[0].lots[0].qty === 2 && !dialogs.some((m) => m.includes('منتهية')), 'the chosen batch (LOT-A × 2), no expiry warning');

  // ── Write off what is left of the expired batch ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-lots"]');
  await p.locator('[data-testid="item-lots"] [data-lot="LOT-OLD"] [data-testid="lot-dispose"]').click(); await p.waitForTimeout(400);
  const old = await lotOf('LOT-OLD');
  ok((await balance(old.id)) === 0 && (await kv(p, 'station.moves.v1')).some((m) => m.dispose && m.lotId === old.id && m.qty === -1), 'إتلاف: the expired batch\'s last kit written off');
  await p.click('[data-testid="stock-moves-toggle"]');
  ok((await p.getByTestId('disposed-total').innerText()).includes('1') && (await p.getByTestId('stock-moves').innerText()).includes('إتلاف'), 'kept as a loss in the stock movements');

  // ── Trace a lot: where it came from and where it went ──
  await p.goto(B + '/store/lots?q=LOT-OLD'); await p.waitForSelector('[data-testid="lot-trace"]');
  const tr = await p.getByTestId('lot-trace').innerText();
  ok((await p.getByTestId('lot-labs').innerText()).includes('مختبر الدفعات') && tr.includes('إتلاف') && (await p.getByTestId('lot-balance').innerText()).includes('0'), 'traced: the lab it reached, the write-off, balance 0');
  await p.goto(B + '/store/lots'); await p.waitForSelector('[data-testid="lots-all"]');
  ok((await p.getByTestId('lots-all').innerText()).includes('منتهية'), 'all batches by expiry, the expired one marked');

  // ── A GS1 barcode fills lot and expiry; once the kit is saved with it, the code finds the kit ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="purchase-scan"]');
  await p.click('[data-testid="entry-kind-opening"]');
  ok(await p.getByTestId('camera-scan').count() >= 1, 'a camera scan button beside the scan field');
  await p.fill('[data-testid="purchase-scan"]', '(01)01234567890128(17)300131(10)GS1LOT'); await p.press('[data-testid="purchase-scan"]', 'Enter');
  ok((await p.inputValue('input[aria-label="لوت السطر 1"]')) === 'GS1LOT' && (await p.inputValue('input[aria-label="إكسباير السطر 1"]')) === '2030-01-31', 'GS1 read: lot GS1LOT, expiry 2030-01-31');
  await p.fill('input[aria-label="جهاز السطر 1"]', 'Test Device'); await p.fill('input[aria-label="مادة السطر 1"]', 'Test Kit');
  await p.fill('input[aria-label="سعر السطر 1"]', '12345');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(500);
  ok((await kit()).gtin === '01234567890128' && (await balance((await lotOf('GS1LOT')).id)) === 1, 'saved: the kit keeps its code, the batch received');
  await p.fill('[data-testid="purchase-scan"]', '01012345678901281730013110GS1LOT2'); await p.press('[data-testid="purchase-scan"]', 'Enter');
  ok((await p.inputValue('input[aria-label="مادة السطر 1"]')) === 'Test Kit' && (await p.inputValue('input[aria-label="لوت السطر 1"]')) === 'GS1LOT2', 'the next scan (no brackets) finds the kit by its code');

  // ── The sale's cost from its batch (Settings) ──
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), lotCost: true });
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر الكلفة');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  await p.locator('[data-testid="board-line"][data-name="Test Kit"]').getByTestId('line-more').click();
  await p.locator('[data-testid="board-line"][data-name="Test Kit"]').getByTestId('line-lot').selectOption((await lotOf('GS1LOT')).id);
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/, { timeout: 15000 });
  ok((await kv(p, 'station.sales.v1')).at(-1).lines[0].unit_cost === 12345, 'per-batch cost: the line costs what its batch cost (12,345)');

  // ── The switches in Settings ──
  await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="pref-warnExpiredSale"]', { state: 'attached', timeout: 15000 }).catch(() => {});
  ok(await p.locator('[data-testid="pref-warnExpiredSale"]').count() === 1 && await p.locator('[data-testid="pref-lotCost"]').count() === 1, 'settings: the expiry warning and per-batch cost');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
