// What came over from the lab station's settings: a sample invoice beside the print options, the
// invoice font, the invoice number as a barcode, «ملء الصفحة» with its notes box, the print and
// WhatsApp buttons under the lines, the lab's last price, delivery status and the package label.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // ── Settings: switched on at once, with «حُفظ ✓» ──
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="pref-delivery"]');
  await p.check('[data-testid="pref-delivery"]'); await p.check('[data-testid="pref-pack-label"]');
  await p.selectOption('[data-testid="pref-label-size"]', '100x50');
  await p.goto(B + '/station/settings#print'); await p.waitForSelector('[data-testid="prefs-font"]');
  await p.click('[data-testid="font-cairo"]'); await p.check('[data-testid="pref-barcode"]');
  await p.check('[data-testid="pref-fill"]'); await p.check('[data-testid="pref-fill-notes"]');
  await p.waitForTimeout(300);
  const prefs = await kv(p, 'station.prefs.v1');
  ok(prefs.deliveryStatus && prefs.packLabel && prefs.labelSize === '100x50' && prefs.reportFont === 'cairo' && prefs.invoiceBarcode && prefs.fillPage && prefs.fillNotes, 'the new options saved at once');
  const pv = p.getByTestId('settings-preview');
  ok(await pv.locator('table[data-fill]').count() === 1 && await pv.getByTestId('doc-fill-notes').count() === 1, 'the preview shows the page filled, with its notes box');
  ok(await p.getByTestId('badge-print').count() === 1, 'the print section counts what is on');

  // ── An invoice with those options ──
  await sellTo(p, 'مختبر الطباعة');
  const sheet = p.locator('#doc-sheet');
  ok((await sheet.evaluate((el) => getComputedStyle(el).fontFamily)).includes('Cairo'), 'the invoice prints in the chosen font');
  ok(await sheet.locator('.doc-barcode svg').waitFor({ timeout: 8000 }).then(() => true, () => false), 'the invoice number prints as a barcode');
  ok(await sheet.locator('table[data-fill]').count() === 1 && await sheet.getByTestId('doc-fill-notes').count() === 1, 'one item: the table fills the page, with a notes box');

  // ── The package label: one per box, sized in Settings ──
  await p.evaluate(() => { window.print = () => {}; });
  await p.fill('input[aria-label="عدد الكراتين"]', '3');
  await p.click('[data-testid="pack-label-print"]');
  await p.waitForSelector('[data-testid="pack-labels"]', { state: 'attached' });
  ok(await p.locator('.pack-label').count() === 3 && (await p.locator('.pack-label').last().innerText()).includes('3 / 3'), 'three labels for three boxes («3 / 3»)');
  ok((await p.locator('.pack-label').first().innerText()).includes('مختبر الطباعة'), 'the label carries the lab');

  // ── Delivery status ──
  await p.click('[data-testid="invoice-deliver"]');
  ok((await kv(p, 'station.sales.v1')).at(-1).delivered_at > 0, 'marked delivered from the invoice');
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="sale-delivery"]');
  ok((await p.getByTestId('sale-delivery').first().innerText()).includes('سُلِّمت'), 'the saved invoices show it delivered');
  await p.selectOption('[data-testid="sales-delivery-filter"]', 'no');
  ok(await p.locator('[data-testid="sales-list"] tr[data-lab]').count() === 0, 'the «لم تُسلَّم» filter leaves it out');
  await p.selectOption('[data-testid="sales-delivery-filter"]', 'all');
  await p.getByTestId('sale-delivery').first().click();
  ok((await p.getByTestId('sale-delivery').first().innerText()).includes('لم تُسلَّم'), 'and back to not delivered with one press');

  // ── The board: the lab's last price, the print and WhatsApp buttons under the lines ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر الطباعة'); await p.locator('[data-testid="board-lab"]').blur();
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.press('[data-testid="board-search"]', 'Enter');
  const line = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  ok(await line.getByTestId('line-last-price').count() === 0 && await line.getByTestId('line-more').count() === 1, 'the lab\'s last price is folded under the line\'s triangle');
  await line.getByTestId('line-more').click();
  ok((await line.getByTestId('line-last-price').innerText()).includes('100,000'), 'the price this lab paid last time shows under the line');
  await line.getByTestId('line-price').fill('90000');
  await line.getByTestId('line-last-price').getByRole('button', { name: 'اعتماده' }).click();
  ok((await line.getByTestId('line-price').inputValue()) === '100000', '«اعتماده» puts that price back');
  ok(await p.getByTestId('board-print-bottom').count() === 1, 'a print button under the totals');
  ok(await p.getByTestId('board-pdf').count() === 0, 'no «PDF» button unless switched on (off by default)');
  // WhatsApp: saved, the invoice made a PDF and sent — here (no share sheet) downloaded, the lab's chat opened.
  await p.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
  const [wa] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('[data-testid="board-whatsapp"]')]);
  await p.waitForFunction(() => window.__opened.length > 0, null, { timeout: 10000 });
  const url = await p.evaluate(() => window.__opened[0]);
  const waPdf = require('node:fs').readFileSync(await wa.path()).toString('latin1');
  ok(url.startsWith('https://wa.me/9647701112233?text=') && (await kv(p, 'station.sales.v1')).length === 2 && waPdf.startsWith('%PDF') && wa.suggestedFilename() === `مختبر الطباعة - ${(await kv(p, 'station.sales.v1')).at(-1).sale_no}.pdf`, `WhatsApp saves the invoice, makes its PDF (${wa.suggestedFilename()}) and opens the lab's chat to send it`);
  // The small «PDF» button, switched on in the settings: between print and WhatsApp.
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), boardPdf: true });
  await p.reload(); await p.waitForSelector('[data-testid="board-pdf"]', { timeout: 20000 });
  const order = await p.locator('[data-testid="board-bottom-actions"] button').evaluateAll((els) => els.map((e) => e.dataset.testid));
  ok(order.join() === 'board-print-bottom,board-pdf,board-whatsapp', `«PDF» between print and WhatsApp (${order.join(' · ')})`);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('[data-testid="board-pdf"]')]);
  ok(require('node:fs').readFileSync(await dl.path()).toString('latin1').startsWith('%PDF'), 'it saves the invoice as a PDF file');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
