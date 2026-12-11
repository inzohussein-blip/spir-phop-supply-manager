// The sales station's money features: credit invoices and payments (balance, statement, overdue),
// quotations that become invoices, partial returns, a lab's own prices, promotions, reps'
// commission — and each feature switched off from Settings.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo, boardSale, nav } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // A lab and an item (100,000, stock 500) through the station's screens.
  await sellTo(p, 'مختبر المال');
  const labId = (await kv(p, 'station.labs.v1'))[0].id;
  const itemId = (await kv(p, 'station.items.v1'))[0].id;

  // ── Credit invoice with a first payment ──
  await nav(p, '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر المال');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').click();
  await p.locator('[data-testid="board-line"]').getByTestId('line-qty').fill('3');
  await p.click('[data-testid="pay-credit"]');
  // More than the invoice: said so, and counted as the whole invoice.
  await p.fill('[data-testid="board-paid-now"]', '900000');
  ok((await p.getByTestId('board-paid-over').innerText()).includes('300,000') && (await p.getByTestId('board-remaining').innerText()).includes('0'), 'a paid amount above the invoice is counted as the invoice (300,000)');
  // «المبلغ المدفوع» with a comma: 100,000 paid of 300,000 → 200,000 stays on credit, on the invoice too.
  await p.fill('[data-testid="board-paid-now"]', '100,000');
  const totalRow = async (k) => (await p.locator(`#doc-sheet [data-total="${k}"]`).innerText()).replace(/\s+/g, ' ');
  ok((await totalRow('المدفوع')).includes('100,000') && (await totalRow('المتبقي (آجل)')).includes('200,000'), 'the invoice being made shows «المدفوع 100,000» and «المتبقي (آجل) 200,000»');
  ok(!(await p.getByTestId('board-pay').innerText()).includes('NaN') && (await p.getByTestId('board-pay').innerText()).includes('بعد الفاتورة: 200,000'), 'with the comma, «بعد الفاتورة» takes the paid part off (200,000)');
  ok(await p.evaluate(() => document.querySelector('[data-testid="board-totals"]')?.parentElement?.contains(document.querySelector('[data-testid="board-pay"]'))) && (await p.getByTestId('board-remaining').innerText()).includes('200,000'), 'cash / credit sits with the invoice lines, with what remains (200,000)');
  ok(await p.getByTestId('board-date').count() === 0 && /\d{1,2}:\d{2}/.test(await p.getByTestId('board-when').innerText()), 'the date is automatic (no field) and the time shows');
  ok((await p.getByTestId('board-preview').innerText()).includes('آجل'), 'the invoice shows «آجل» and its due date');
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/);
  const credit = (await kv(p, 'station.sales.v1')).at(-1);
  ok(credit.pay === 'credit' && !credit.due_date && credit.net_total === 300000, 'credit invoice saved, no due date unless chosen (optional)');
  ok((await p.getByTestId('board-preview').innerText()).includes('الوقت'), 'the invoice prints its time');
  ok((await kv(p, 'station.payments.v1')).length === 1 && (await kv(p, 'station.payments.v1'))[0].amount === 100000, 'the paid part is a receipt of 100,000');
  ok((await totalRow('المدفوع')).includes('100,000') && (await totalRow('المتبقي (آجل)')).includes('200,000') && (await p.getByTestId('board-paid').innerText()).includes('100,000'), 'saved: the board and its invoice still show paid 100,000 and 200,000 on credit');

  // ── Debts page: balance 200,000; a payment of 50,000 ──
  await nav(p, '/station/debts'); await p.waitForSelector('[data-testid="debts-list"] tr[data-lab="مختبر المال"]');
  const row = p.locator('tr[data-lab="مختبر المال"]');
  ok((await row.getByTestId('debt-balance').innerText()).includes('200,000'), 'the lab owes 200,000');
  await row.getByRole('button', { name: /دفعة/ }).click();
  await p.fill('input[aria-label="المبلغ"]', '50000');
  await p.getByTestId('payment-dialog').getByRole('button', { name: 'حفظ الدفعة' }).click(); await p.waitForTimeout(400);
  ok((await row.getByTestId('debt-balance').innerText()).includes('150,000'), 'after a payment it owes 150,000');

  // ── Statement ──
  await row.getByRole('link', { name: /كشف حساب/ }).click(); await p.waitForURL(/\/station\/statement\//);
  const st = await p.locator('#doc-sheet').innerText();
  ok(st.includes('فاتورة آجلة') && st.includes('سند قبض') && st.includes('150,000'), 'the statement lists the invoice, the receipts and the balance');

  // ── Overdue: an invoice due yesterday ──
  const sales = await kv(p, 'station.sales.v1');
  const y = new Date(Date.now() - 2 * 86400000).toLocaleDateString('en-CA');
  await kvPut(p, 'station.sales.v1', sales.map((s) => (s.id === credit.id ? { ...s, due_date: y } : s)));
  await p.goto(B + '/station/debts'); await p.waitForSelector('[data-testid="overdue-list"] li');
  ok((await p.getByTestId('overdue-list').innerText()).includes('مختبر المال'), 'the late invoice is in «الفواتير المتأخرة»');
  ok((await p.locator('aside a[href="/station/labs"]').innerText()).includes('1'), 'the side menu counts it («المختبرات والديون»)');
  ok(await p.locator('[data-testid="station-tabs"] a[href="/station/labs"]').count() === 1 && await p.locator('[data-testid="station-tabs"] a[href="/station/debts"][aria-current=page]').count() === 1, 'debts are a tab beside the labs');
  await p.goto(B + '/station/invoice/' + credit.id); await p.waitForSelector('[data-testid="invoice-due"]');
  ok((await p.getByTestId('invoice-due').innerText()).includes('متأخرة'), 'the invoice says it is late');

  // ── Partial return: 1 kit back, off the balance ──
  await p.getByRole('button', { name: /مرتجع/ }).click();
  await p.getByTestId('return-dialog').locator('input[aria-label^="مرتجع"]').first().fill('1');
  await p.getByTestId('return-dialog').getByRole('button', { name: 'حفظ المرتجع' }).click(); await p.waitForTimeout(500);
  const ret = (await kv(p, 'station.returns.v1'))[0];
  ok(ret && ret.total === 100000 && ret.refund === 'credit', 'a return of 1 kit (100,000) off the balance');
  const item = (await kv(p, 'station.items.v1')).find((i) => i.id === itemId);
  ok(item.quantity === 500 - 1 - 3 + 1, `the kit went back to the stock (${item.quantity})`);
  await p.goto(B + '/station/debts'); await p.waitForSelector('tr[data-lab="مختبر المال"]');
  ok((await p.locator('tr[data-lab="مختبر المال"]').getByTestId('debt-balance').innerText()).includes('50,000'), 'the balance drops by the return (50,000)');
  await p.goto(B + '/accounts/report'); await p.waitForSelector('#doc-sheet');
  ok((await p.locator('#doc-sheet').innerText()).includes('المرتجعات'), 'the accounts report shows the returns');

  // ── A new invoice for the same lab prints what it still owes (50,000) under the totals ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر المال');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').click();
  await p.waitForSelector('[data-testid="board-preview"] [data-total="ديون سابقة"]', { timeout: 5000 }).catch(() => {});
  ok(((await p.locator('[data-testid="board-preview"] [data-total="ديون سابقة"]').innerText().catch(() => '')) || '').includes('50,000'), 'the invoice shows the previous debts (50,000) with the totals');
  ok(((await p.locator('[data-testid="board-preview"] [data-total="المجموع"]').innerText().catch(() => '')) || '').includes('150,000'), '«المجموع» adds the previous debts (100,000 + 50,000)');

  // ── Quotation → invoice ──
  await p.goto(B + '/station?new=quote'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر العرض');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').click();
  await p.locator('[data-testid="board-line"]').getByTestId('line-qty').fill('2');
  const stockBefore = (await kv(p, 'station.items.v1')).find((i) => i.id === itemId).quantity;
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?quote=/);
  const qt = (await kv(p, 'station.quotes.v1'))[0];
  ok(qt && qt.status === 'open' && qt.net_total === 200000, `quotation ${qt?.quote_ref} saved`);
  ok((await kv(p, 'station.items.v1')).find((i) => i.id === itemId).quantity === stockBefore, 'a quotation takes nothing from the stock');
  ok((await p.getByTestId('board-preview').innerText()).includes('عرض سعر'), 'it prints as «عرض سعر»');
  await p.goto(B + '/station/quotes'); await p.waitForSelector('[data-testid="quotes-list"] tr[data-quote="مختبر العرض"]');
  await p.locator('tr[data-quote="مختبر العرض"]').getByRole('link', { name: 'فتح' }).click();
  await p.waitForSelector('[data-testid="quote-convert"]');
  await p.click('[data-testid="quote-convert"]');
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/);
  ok((await kv(p, 'station.quotes.v1'))[0].status === 'converted' && (await kv(p, 'station.sales.v1')).some((s) => s.quote_id === qt.id), 'converted: an invoice, and the quotation closed');
  ok((await kv(p, 'station.items.v1')).find((i) => i.id === itemId).quantity === stockBefore - 2, 'the invoice took the stock');

  // ── A lab's own price, and a promotion 10 + 1 ──
  await p.goto(B + '/station/pricing'); await p.waitForSelector('[data-testid="lab-prices"]');
  await p.selectOption('select[aria-label="المختبر"]', labId);
  const pr = p.locator('[data-testid="lab-prices"] tr[data-item="Test Kit"]');
  await pr.locator('input[aria-label="سعر خاص Test Kit"]').fill('80000'); await pr.locator('input[aria-label="سعر خاص Test Kit"]').blur(); await p.waitForTimeout(300);
  ok((await kv(p, 'station.labPrices.v1'))[0]?.price === 80000, 'a special price for the lab');
  await p.getByRole('button', { name: 'العروض' }).click();
  await p.selectOption('select[aria-label="هدف العرض"]', `item:${itemId}`);
  await p.fill('input[aria-label="اشترِ"]', '10'); await p.fill('input[aria-label="مجاناً"]', '1');
  await p.getByRole('button', { name: /إضافة العرض/ }).click(); await p.waitForTimeout(300);
  ok((await kv(p, 'station.promos.v1')).length === 1, 'a promotion 10 + 1');
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر المال');
  await p.fill('[data-testid="board-search"]', 'Test Kit');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').click();
  const line = p.locator('[data-testid="board-line"]');
  ok((await line.getByTestId('line-price').inputValue()) === '80000' && (await line.getByTestId('line-special').count()) === 1, 'the board uses the lab\'s own price');
  await line.getByTestId('line-qty').fill('20');
  ok((await line.getByTestId('line-free').inputValue()) === '2' && (await line.getByTestId('line-promo').count()) === 1, 'the promotion adds 2 free for 20');

  // ── Reps' commission ──
  await p.click('[data-testid="board-new"]');
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="prefs-reps"]');
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب العمولة'); await p.click('[data-testid="prefs-reps"] button:has-text("إضافة")'); await p.waitForTimeout(300);
  await p.fill('input[aria-label="عمولة مندوب العمولة"]', '5'); await p.locator('input[aria-label="عمولة مندوب العمولة"]').blur(); await p.waitForTimeout(300);
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-rep"]');
  await p.selectOption('[data-testid="board-rep"]', 'مندوب العمولة');
  await boardSale(p, 'مختبر العمولة', [{ item: 'Test Kit', qty: 2 }]);
  await p.goto(B + '/accounts/reports?tab=reps'); await p.waitForSelector('[data-testid="analysis-reps"] tr[data-rep="مندوب العمولة"]');
  ok((await p.locator('tr[data-rep="مندوب العمولة"]').getByTestId('rep-commission').innerText()).includes('10,000'), 'commission 5% of 200,000 = 10,000');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="tab-excel"]')]);
  const buf = require('node:fs').readFileSync(await dl.path());
  ok(buf.subarray(0, 2).toString('latin1') === 'PK' && dl.suggestedFilename().endsWith('.xlsx'), 'the reports export to Excel (one button for the tab shown)');

  // ── «التقارير»: one page in tabs, one period for all of them, simple / advanced, into the details ──
  ok(await p.locator('aside a[href="/accounts/reports"]').count() === 1 && await p.locator('aside a[href="/accounts/analysis"], aside a[href="/accounts/stats"], aside a[href="/accounts/labs"], aside a[href="/accounts/stock"], aside a[href="/accounts/report"]').count() === 0, 'the menu: one «التقارير» instead of five pages');
  ok(await p.locator('[role=tablist] [data-testid^="rtab-"]').count() === 6, 'six tabs: sales · labs · devices · debts · reps · stock');
  await p.click('[data-testid="period-year"]'); await p.click('[data-testid="rtab-sales"]'); await p.waitForSelector('[data-testid="sales-figures"]');
  ok((await p.getByTestId('period-year').getAttribute('aria-pressed')) === 'true', 'the period chosen once is kept across the tabs');
  await p.click('[data-testid="mode-simple"]');
  ok(await p.getByTestId('analysis-compare').count() === 0, 'simple: the main figures, no period comparison');
  await p.click('[data-testid="mode-advanced"]');
  ok(await p.getByTestId('analysis-compare').count() === 1, 'advanced: the comparison appears');
  await p.click('[data-testid="mode-simple"]');
  ok(await p.getByTestId('sales-figures').getByTestId('hint').count() >= 3, 'each main figure explains how it is worked out (؟)');
  await p.click('[data-testid="rtab-debts"]'); await p.waitForSelector('[data-testid="debts-view"]');
  const debtRow = p.locator('[data-testid="debts-table"] tr[data-lab="مختبر المال"]');
  ok((await debtRow.innerText()).includes('50,000') && await debtRow.locator('a[href^="/station/statement/"]').count() === 1, 'debts: each lab with its balance and a way into its statement');
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-kpis"]');
  ok(await p.locator('[data-testid="dash-kpis"] a[href="/accounts/reports?tab=sales"]').count() >= 1 && await p.locator('[data-testid="dash-debts"] a[href="/accounts/reports?tab=debts"]').count() >= 1, 'the board\'s figures open their reports');

  // ── The automatic date and the printed time, switched off from Settings ──
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="pref-auto-date"]');
  await p.uncheck('[data-testid="pref-auto-date"]'); await p.uncheck('[data-testid="pref-print-time"]'); await p.waitForTimeout(300);
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر المال');
  ok(await p.getByTestId('board-date').count() === 1 && !/\d{1,2}:\d{2}/.test(await p.getByTestId('board-preview').innerText()), 'switched off: the date field is back and no time is printed');
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="pref-auto-date"]');
  await p.check('[data-testid="pref-auto-date"]'); await p.check('[data-testid="pref-print-time"]'); await p.waitForTimeout(300);

  // ── Features switched off from Settings ──
  // Rep orders also arrive in «عروض الأسعار»: the page leaves the menu when both are off (rep orders: «محطة المندوب»).
  await p.goto(B + '/reps/settings#order'); await p.waitForSelector('[data-testid="feat-reporders"]');
  await p.uncheck('[data-testid="feat-reporders"]'); await p.waitForTimeout(300);
  await p.goto(B + '/station/settings#features'); await p.waitForSelector('[data-testid="prefs-features"]');
  await p.uncheck('[data-testid="feat-quotes"]'); await p.uncheck('[data-testid="feat-credit"]'); await p.waitForTimeout(300);
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="station-tabs"]');
  const noQuotes = await p.locator('[data-testid="station-tabs"] a[href="/station/quotes"]').count() === 0;
  await p.goto(B + '/station/labs'); await p.waitForTimeout(800);
  ok(noQuotes && await p.locator('a[href="/station/debts"]').count() === 0, 'switched off: their tabs are gone');
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  ok(await p.getByTestId('board-mode').count() === 0 && await p.getByTestId('board-pay').count() === 0, 'and the board hides quotation mode and cash / credit');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
