// The direct sale and returns: a free item counts at its price and comes off as a discount; a
// discount on the whole invoice; the lab's last invoice repeated and its usual items; Enter in the
// search adds; an invoice put aside and resumed; a warning under cost; a return of one item, of the
// whole invoice, and one started from the returns tab.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // ── Free: in the total at its price, off again as a discount ──
  await sellTo(p, 'مختبر اللوحة', { free: 1 });
  let s = (await kv(p, 'station.sales.v1')).at(-1);
  ok(s.gross_total === 200000 && s.discount_total === 100000 && s.free_value === 100000 && s.net_total === 100000, `free counted in the total and the discount (${s.gross_total} − ${s.discount_total} = ${s.net_total})`);
  // Off by default: the free item is «مجاني» on its line and stays out of the totals box.
  const doc = await p.locator('#doc-sheet').innerText();
  const box0 = await p.locator('[data-total="المجموع"]').evaluate((el) => el.parentElement.innerText);
  ok(doc.includes('مجاني FREE') && !box0.includes('المجاني') && !box0.includes('الخصم') && box0.includes('100,000') && !box0.includes('200,000'), 'free off the totals box: الإجمالي 100,000, no discount, «مجاني» on the line');
  // Chosen in the settings: in the box at its price, off again inside the discount.
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeInTotals: true });
  await p.reload(); await p.waitForSelector('#doc-sheet');
  const doc1 = await p.locator('#doc-sheet').innerText();
  const freeRow = await p.locator('[data-total="free-disc"]').innerText();
  ok(freeRow.includes('خصم المجاني') && freeRow.includes('100,000') && await p.locator('#doc-sheet [data-total="الخصم"]').count() === 0, 'with the setting on: the free items\' value on its own row («خصم المجاني»), no discount row when there is none');
  // The row's name is the company's choice; a percentage discount stays on its own row, never added to it.
  const sid = s.id;
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeInTotals: true, freeDiscLabel: 'كلفة المواد المجانية' });
  await kvPut(p, 'station.sales.v1', (await kv(p, 'station.sales.v1')).map((x) => (x.id === sid ? { ...x, discount_total: x.discount_total + 10000, net_total: x.net_total - 10000 } : x)));
  await p.reload(); await p.waitForSelector('#doc-sheet');
  ok((await p.locator('[data-total="free-disc"]').innerText()).includes('كلفة المواد المجانية') && (await p.locator('[data-total="free-disc"]').innerText()).includes('100,000') && (await p.locator('#doc-sheet [data-total="الخصم"]').innerText()).includes('خصم المدفوع') && (await p.locator('#doc-sheet [data-total="الخصم"]').innerText()).includes('10,000'), 'a renamed free row (100,000), and the discount on its own row (10,000) — not added together');
  await kvPut(p, 'station.sales.v1', (await kv(p, 'station.sales.v1')).map((x) => (x.id === sid ? { ...x, discount_total: x.discount_total - 10000, net_total: x.net_total + 10000 } : x)));
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeInTotals: false });
  // The accounts report follows the same setting: the free kit out of the sales and the discounts.
  await p.goto(B + '/accounts/reports?tab=sales'); await p.waitForSelector('#doc-sheet');
  const rep0 = await p.locator('#doc-sheet').innerText();
  ok(rep0.includes('خارج الإجمالي') && rep0.includes('100,000') && !rep0.includes('200,000'), 'the report: the free kit kept out of the sales (100,000, not 200,000)');

  // ── The board: the lab's last invoice, its usual items, Enter, the whole-invoice discount ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر اللوحة'); await p.locator('[data-testid="board-lab"]').blur();
  await p.waitForSelector('[data-testid="board-repeat"]', { timeout: 10000 });
  ok(await p.locator('[data-testid="board-fav"][data-name="Test Kit"]').count() === 1, 'the lab\'s usual items show as quick buttons');
  await p.click('[data-testid="board-repeat"]');
  let line = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  ok(await line.count() === 1 && (await line.getByTestId('line-qty').inputValue()) === '1' && (await line.getByTestId('line-free').inputValue()) === '1', 'its last invoice repeated (1 + 1 free)');
  await p.locator('[data-testid="board-fav"][data-name="Test Kit"]').click();
  ok((await line.getByTestId('line-qty').inputValue()) === '2', 'a quick button adds one more');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.press('[data-testid="board-search"]', 'Enter');
  ok((await line.getByTestId('line-qty').inputValue()) === '3' && (await p.inputValue('[data-testid="board-search"]')) === '', 'Enter in the search adds the first item (and clears it)');
  // Each item has its own discount — an amount by default (Settings), or a percentage.
  ok(await p.getByTestId('board-all-discount').count() === 0 && await line.getByTestId('line-disc').count() === 1, 'no whole-invoice discount: the line\'s own discount, as an amount by default');
  await line.getByTestId('line-disc').fill('30000');
  ok((await p.getByTestId('board-net').innerText()).includes('270,000'), 'net: 3 × 100,000 − 30,000 = 270,000 (the free one off as a discount)');
  await line.getByTestId('line-dk-pct').click();
  ok((await line.getByTestId('line-pct').inputValue()) === '10' && (await p.getByTestId('board-net').innerText()).includes('270,000'), 'switched to %: the same discount, 10%');

  // ── Under cost: warned ──
  await line.getByTestId('line-price').fill('50000');
  ok(await line.getByTestId('line-below-cost').count() === 0 && await line.locator('[data-testid="line-more"][data-under="true"]').count() === 1, 'under the cost: folded, its triangle marked');
  await line.getByTestId('line-more').click();
  ok(await line.getByTestId('line-below-cost').count() === 1, 'a price under the cost (60,000) is flagged');
  ok((await line.getByTestId('line-price-change').innerText()).includes('100,000') && (await line.getByTestId('line-price-change').innerText()).includes('50,000'), 'the price typed on this invoice is marked (from 100,000 to 50,000)');
  // Cost and profit on the screen (never printed): per line and for the invoice.
  await line.getByTestId('line-price').fill('120000');
  ok((await line.getByTestId('line-margin').innerText()).includes('60,000') && await p.getByTestId('board-profit').count() === 1 && !(await p.getByTestId('board-preview').innerText()).includes('ربح الفاتورة'), 'each line shows its cost and profit, the invoice its profit — not on the printed invoice');
  // «اعتماده كسعر بيع للمادة»: asked first, then the item's sale price.
  await line.getByTestId('line-adopt-price').click(); await p.waitForTimeout(300);
  ok((await kv(p, 'station.items.v1')).find((i) => i.name === 'Test Kit').price === 120000 && await line.getByTestId('line-price-change').count() === 0, 'adopted: the item\'s sale price is now 120,000');
  await line.getByTestId('line-price').fill('100000');
  await line.getByTestId('line-adopt-price').click(); await p.waitForTimeout(300);
  ok((await kv(p, 'station.items.v1')).find((i) => i.name === 'Test Kit').price === 100000, 'and back to 100,000 the same way');

  // ── The keyboard through a line: + / − on the quantity, Enter to the next box, back to the search ──
  const kb = () => p.evaluate(() => document.activeElement?.getAttribute('data-kb') || document.activeElement?.getAttribute('data-testid'));
  await line.getByTestId('line-qty').focus();
  await p.keyboard.press('+'); await p.keyboard.press('+'); await p.keyboard.press('-');
  ok((await line.getByTestId('line-qty').inputValue()) === '4', 'on the quantity: + + − → 4');
  await p.keyboard.press('Minus');
  ok((await line.getByTestId('line-qty').inputValue()) === '3', 'and − again → 3');
  const path = [];
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Enter'); path.push(await kb()); }
  ok(path.join(' ') === 'free price disc board-search', `Enter: quantity → free → price → discount → search (${path.join(' → ')})`);
  await p.keyboard.press('ArrowDown');
  ok((await kb()) === 'qty', '↓ from the empty search: back to the last line\'s quantity');

  // ── Put aside, then resumed ──
  await p.click('[data-testid="board-hold"]');
  ok(await p.locator('[data-testid="board-line"]').count() === 0 && await p.getByTestId('board-drafts').count() === 1, 'the invoice is put aside and the board is clear');
  // Put aside on an earlier day: resumed with today's date (the date field is hidden — «تاريخ تلقائي»).
  const held = await kv(p, 'station.drafts.v1'); held[0].form.date = '2020-01-01'; await kvPut(p, 'station.drafts.v1', held);
  await p.reload(); await p.waitForSelector('[data-testid="draft-resume"]');
  await p.click('[data-testid="draft-resume"]');
  const todayYmd = await p.evaluate(() => new Date().toLocaleDateString('en-CA'));
  ok((await p.getByTestId('board-when').innerText()).includes(todayYmd) && !(await p.getByTestId('board-preview').innerText()).includes('2020-01-01'), 'an invoice resumed from an earlier day takes today\'s date (preview and header)');
  line = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  ok((await p.inputValue('[data-testid="board-lab"]')) === 'مختبر اللوحة' && (await line.getByTestId('line-qty').inputValue()) === '3' && await p.getByTestId('board-drafts').count() === 0, 'resumed as it was');
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/, { timeout: 15000 });
  const sales = await kv(p, 'station.sales.v1');
  ok(sales.length === 2, 'saved');

  // ── Return: one item, from the invoice ──
  const first = sales[0];
  await p.goto(B + '/station/invoice/' + first.id); await p.click('button:has-text("مرتجع")');
  const dlg = p.getByTestId('return-dialog');
  await dlg.locator('[data-return-line="Test Kit"]').first().getByTestId('return-pick').click();
  ok((await dlg.getByTestId('return-total').innerText()).includes('1 مادة'), 'one item picked by its box (all of it)');
  await dlg.getByRole('button', { name: 'حفظ المرتجع' }).click(); await p.waitForTimeout(600);
  let rets = await kv(p, 'station.returns.v1');
  ok(rets.length === 1 && rets[0].lines.length === 1, 'a return of one item');

  // ── Return: the whole invoice, started from the returns tab ──
  await p.goto(B + '/station/returns'); await p.fill('[data-testid="return-find"]', 'مختبر اللوحة');
  await p.waitForSelector('[data-testid="return-found"] button');
  ok(await p.locator('[data-testid="return-found"] li').count() === 2, 'the returns tab finds the lab\'s invoices that still have items');
  await p.locator('[data-testid="return-found"] button').first().click();
  await p.getByTestId('return-all').click();
  ok((await p.getByTestId('return-total').innerText()).includes('2 مادة'), '«إرجاع الفاتورة كاملة» picks every item');
  await p.getByTestId('return-dialog').getByRole('button', { name: 'حفظ المرتجع' }).click(); await p.waitForTimeout(600);
  rets = await kv(p, 'station.returns.v1');
  ok(rets.length === 2 && (await p.getByTestId('returns-list').innerText()).includes('مختبر اللوحة'), 'the whole invoice returned, listed in the tab');

  // ── Under cost with «منع الحفظ» (Settings): the invoice is not saved ──
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), belowCostPolicy: 'block' });
  const nSales = (await kv(p, 'station.sales.v1')).length;
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر اللوحة');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  await p.locator('[data-testid="board-line"][data-name="Test Kit"]').getByTestId('line-price').fill('50000');
  await p.click('[data-testid="board-save"]'); await p.waitForTimeout(600);
  ok((await kv(p, 'station.sales.v1')).length === nSales && new URL(p.url()).search === '', 'a sale under cost is refused when Settings say «منع الحفظ»');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), belowCostPolicy: 'warn' });

  // ── Settings (off by default): choosing an item again adds one; a summary bar under the lines ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click(); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  ok(await p.locator('[data-testid="board-line"]').count() === 0 && await p.getByTestId('board-summary').count() === 0, 'default: the second choice takes it off, no summary bar');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), mergeRepeat: true, lineSummary: true });
  await p.reload(); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click(); await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click();
  const ml = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  ok(await ml.count() === 1 && (await ml.getByTestId('line-qty').inputValue()) === '2', 'with the setting: chosen twice → one line, quantity 2');
  await require('./lib.cjs').fillFree(ml, 1); await ml.getByTestId('line-disc').fill('5000');
  ok((await p.getByTestId('summary-qty').innerText()) === '2' && (await p.getByTestId('summary-free').innerText()) === '1' && (await p.getByTestId('summary-disc').innerText()).includes('5,000'), 'the summary bar: quantity 2, free 1, discounts 5,000');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), mergeRepeat: false, lineSummary: false });

  // ── The free quantity: its own narrow column by default; a 🎁 button; «10+2» in the quantity; folded; the old row ──
  await p.reload(); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.press('[data-testid="board-search"]', 'Enter');
  let fl = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  ok(await fl.getByTestId('line-free').count() === 1 && await fl.getByTestId('line-free-open').count() === 0 && await fl.getByTestId('line-note').count() === 0 && !(await fl.innerText()).includes('مجاني Free'),
    'default: the free box in a narrow column beside the quantity, the note folded');
  await fl.getByTestId('line-more').click();
  ok(await fl.getByTestId('line-note').count() === 1, 'the note under the triangle');
  const load = async (mode) => {
    await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeInput: mode });
    await p.reload(); await p.waitForSelector('[data-testid="board-lab"]');
    await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.press('[data-testid="board-search"]', 'Enter');
    fl = p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  };
  await load('button');
  ok(await fl.getByTestId('line-free').count() === 0 && await fl.getByTestId('line-free-open').count() === 1, '«🎁»: no free box until the gift is pressed');
  await fl.getByTestId('line-free-open').click(); await fl.getByTestId('line-free').fill('2');
  ok((await fl.getByTestId('line-free-open').innerText()).includes('2'), '🎁 opens the free box and shows its count');
  await load('plus');
  await fl.getByTestId('line-qty').fill('5+1');
  ok((await p.getByTestId('board-net').innerText()).includes('500,000') && (await fl.getByTestId('line-qty').inputValue()) === '5+1' && await fl.getByTestId('line-free').count() === 0, '«5+1»: five paid, one free (net 500,000)');
  await load('fold');
  ok(await fl.getByTestId('line-free').count() === 0, 'free input «fold»: under the triangle');
  await load('row');
  ok(await fl.getByTestId('line-free').count() === 1 && (await fl.innerText()).includes('مجاني Free'), 'free input «row»: the old row');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeInput: 'column' });

  // ── Settings → «شاشة البيع»: a sample line under the options follows them ──
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="board-preview-settings"]');
  const pv = p.getByTestId('board-preview-settings');
  ok(await pv.getAttribute('data-free') === 'column' && await pv.getByTestId('preview-summary').count() === 0, 'the sample: the free column, no summary bar');
  await p.click('[data-testid="pref-free-input"] [data-value="plus"]'); await p.check('[data-testid="pref-line-summary"]');
  ok(await pv.getAttribute('data-free') === 'plus' && (await pv.innerText()).includes('10+2') && await pv.getByTestId('preview-summary').count() === 1, 'changing the options changes the sample at once («10+2», the summary bar)');
  await p.click('[data-testid="pref-free-input"] [data-value="column"]'); await p.uncheck('[data-testid="pref-line-summary"]');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
