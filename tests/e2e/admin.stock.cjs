// The admin panel's stock, reports and after-sales (company codes off): receipts into batches at a
// weighted cost, sales first-expiring-first, the trash giving back to the batches, a stocktake, the
// reorder list, reps and their commission in the deeper reports (with Excel), the day's dashboard,
// and a lab's device with its maintenance and a fault report.
const { B, ok, launch, done, ymdBaghdad: ymd, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(d.defaultValue()) : d.accept()));

  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  const menu = ['/today', '/analysis', '/receiving', '/stocktake', '/reorder', '/service'];
  ok((await Promise.all(menu.map((h) => p.locator(`aside a[href="${h}"]`).count()))).every((n) => n === 1), 'side menu: the day, deeper reports, receipts, stocktake, reorder, service');

  const stamp = Date.now().toString(36);
  const REP = `مندوب ${stamp}`;
  const LAB = `مختبر المخزن ${stamp}`, ITEM = `Lot Kit ${stamp}`, LA = `A-${stamp}`, LB = `B-${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first(); // the page may briefly hold two copies while it streams in
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('5');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const stock = async () => { await p.goto(B + '/inventory'); return Number(((await p.locator('tr', { hasText: ITEM }).first().innerText()).match(/(\d+)\s*كت/) || [])[1]); };

  // ── Receipts: batch A (far expiry) 10, batch B (soon) 5, at 80,000 → cost averages ──
  const receive = async (lot, expiry, qty) => {
    await p.goto(B + '/receiving'); await p.waitForSelector('[data-testid="receive-form"]');
    await p.selectOption('select[aria-label="مادة الاستلام"]', { label: ITEM });
    await p.fill('input[aria-label="كمية الاستلام"]', String(qty)); await p.fill('input[aria-label="كلفة الوحدة"]', '80000');
    await p.fill('input[aria-label="رقم الدفعة"]', lot); await p.fill('input[aria-label="تاريخ الانتهاء"]', expiry);
    await p.fill('input[aria-label="المورّد"]', 'مورّد اللوحة');
    await p.click('[data-testid="receive-save"]');
    await p.locator(`[data-testid="lots-list"] tr[data-lot="${lot}"]`).waitFor({ timeout: 15000 });
  };
  await receive(LA, ymd(700), 10);
  await receive(LB, ymd(30), 5);
  ok((await stock()) === 20, 'received into the stock (5 + 10 + 5)');
  ok((await p.locator('tr', { hasText: ITEM }).first().innerText()).includes('75,000'), 'the cost is the weighted average (75,000)');
  await p.goto(B + '/receiving');
  ok((await p.locator(`[data-testid="lots-list"] tr[data-lot="${LB}"]`).innerText()).includes('بعد'), 'batch B is flagged as expiring soon');

  // ── A sale of 7: 5 from B (expires first), then 2 from A ──
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
  await p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]`).locator('input[aria-label="الكمية"]').fill('7');
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const salePath = new URL(p.url()).pathname;
  // The expiry and lot columns follow «الإعدادات ← الفاتورة المطبوعة» (off by default).
  const invoiceLots = async (on) => {
    await p.goto(B + '/settings'); const box = p.getByTestId('panel-invoice-prefs');
    await box.locator('input[aria-label="الإكسباير واللوت في الفاتورة"]').setChecked(on);
    await p.getByTestId('panel-prefs').getByRole('button', { name: 'حفظ', exact: true }).click(); await p.waitForTimeout(800);
    await p.goto(B + salePath); await p.locator('[data-testid="invoice-lines"] thead').first().waitFor();
  };
  await invoiceLots(false);
  const off = await p.locator('[data-testid="invoice-lines"] thead').first().innerText();
  ok(!off.includes('اللوت') && !off.includes('الإكسباير'), 'the lot option off: no expiry or lot columns');
  await invoiceLots(true);
  const inv = await p.locator('#doc-sheet').first().innerText();
  ok(inv.includes(LB) && inv.includes(LA) && inv.indexOf(LB) < inv.indexOf(LA), 'first expiring first: the invoice\'s lot column prints batch B then A');
  const head = (await p.locator('[data-testid="invoice-lines"] thead').first().innerText()).replace(/\s+/g, ' ');
  ok(['ت', 'الجهاز', 'المادة', 'العدد', 'الإكسباير', 'اللوت', 'السعر للواحد', 'المجموع'].every((h, i, a) => head.indexOf(h) >= 0 && (i === 0 || head.indexOf(h) > head.indexOf(a[i - 1]))),
    `the invoice columns: ت · الجهاز · المادة · العدد · الإكسباير · اللوت · السعر للواحد · المجموع (${head})`);
  await p.goto(B + '/receiving');
  ok(await p.locator(`[data-testid="lots-list"] tr[data-lot="${LB}"]`).count() === 0 && (await p.locator(`[data-testid="lots-list"] tr[data-lot="${LA}"]`).innerText()).includes('8'), 'batch B used up, A left with 8');

  // ── The trash gives the items back to their batches ──
  await p.goto(B + salePath); await p.click('[data-testid="sale-trash"]'); await p.waitForURL(/\/trash/);
  await p.goto(B + '/receiving');
  ok((await p.locator(`[data-testid="lots-list"] tr[data-lot="${LB}"]`).innerText()).includes('5'), 'deleted: batch B has its 5 again');

  // ── Stocktake: batch B counted 4 → −1 ──
  await p.goto(B + '/stocktake'); await p.waitForSelector('[data-testid="count-list"]');
  const countHead = await p.locator('[data-testid="count-list"] thead').innerText();
  ok(['الجهاز', 'ما تم بيعه', 'ما أُعطي مجاناً', 'العدد الفعلي', 'سعر البيع'].every((x) => countHead.includes(x)) && (await p.locator('[data-testid="count-totals"]').count()) === 1,
    'stocktake sheet: device, sold, free, actual count, sale price, totals');
  await p.fill(`input[aria-label="معدود ${ITEM} ${LB}"]`, '4');
  await p.click('[data-testid="count-save"]'); await p.waitForURL(/\/stocktake\/[0-9a-f-]{36}$/, { timeout: 20000 });
  ok((await p.locator('#doc-sheet').first().innerText()).includes('محضر جرد'), 'the stocktake prints its record');
  ok((await stock()) === 19, 'the difference was written (20 − 1)');

  // ── Reorder: a level of 30 → the item is on the purchase order ──
  await p.goto(B + '/reorder');
  const min = p.locator(`input[aria-label="الحد الأدنى ${ITEM}"]`).first();
  await min.fill('30'); await min.blur(); await p.waitForTimeout(1000); await p.reload();
  ok((await p.locator('#doc-sheet').first().innerText()).includes(ITEM) && (await p.locator('#doc-sheet').first().innerText()).includes('طلب شراء'), 'reorder: the item is on the purchase order');

  // ── A rep with 5% commission ──
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-reps"]');
  await p.fill('input[aria-label="اسم المندوب"]', REP); await p.getByTestId('panel-reps').getByRole('button', { name: 'إضافة' }).click();
  await p.fill(`input[aria-label="عمولة ${REP}"]`, '5');
  await p.getByTestId('panel-prefs').getByRole('button', { name: 'حفظ', exact: true }).click(); await p.waitForTimeout(1000);
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
  await p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]`).locator('input[aria-label="الكمية"]').fill('2');
  await p.selectOption('[data-testid="pos-rep"]', REP);
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  await p.goto(B + '/analysis');
  ok(await p.getByTestId('analysis-compare').count() === 1 && await p.getByTestId('analysis-reps').count() === 0 && await p.getByTestId('analysis-periods').locator('a').count() === 5,
    'analysis opens on the summary (comparison), with quick periods; one part at a time');
  await p.click('[data-testid="atab-reps"]'); await p.waitForSelector('[data-testid="analysis-reps"]');
  ok((await p.locator(`tr[data-rep="${REP}"]`).first().getByTestId('rep-commission').innerText()).includes('10,000'), 'commission 5% of 200,000 = 10,000');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="analysis-excel"]')]);
  const xl = require('node:fs').readFileSync(await dl.path());
  ok(dl.suggestedFilename().endsWith('.xlsx') && xl.subarray(0, 2).toString('latin1') === 'PK', 'the reports export to Excel');
  // The page lists the 50 most profitable items (a database holding many earlier runs can push this
  // one past them): its search finds it anyway, and the Excel file (stored, not compressed) holds every item.
  await p.click('[data-testid="atab-items"]'); await p.waitForSelector('[data-testid="analysis-items-search"]');
  await p.fill('[data-testid="analysis-items-search"]', ITEM);
  ok(await p.locator(`[data-testid="analysis-items"] tr[data-row="${ITEM}"]`).count() === 1 && await p.locator('[data-testid="analysis-items"] tbody tr').count() === 1, 'the search in profit per item finds the item');
  ok(xl.includes(Buffer.from(ITEM, 'utf8')), 'the Excel file lists the item');

  // ── The day's dashboard ──
  await p.goto(B + '/today');
  // Wait for the page to finish streaming in (it may briefly hold two copies).
  await p.waitForFunction((lot) => document.querySelector('[data-testid="today-expiry"]')?.textContent?.includes(lot), LB, { timeout: 15000 }).catch(() => {});
  const dayText = await p.locator('main').innerText();
  ok(await p.getByTestId('today-sales').count() >= 1 && ((await p.getByTestId('today-expiry').first().innerText()).includes(LB) || await p.getByTestId('today-expiry-more').count() >= 1) && await p.getByTestId('today-count').count() >= 1,
    'the day: sales, expiring batch B, the stocktake' + (dayText.includes(LB) || dayText.includes('دفعات أخرى') ? '' : ` (page: ${dayText.slice(0, 300).replace(/\s+/g, ' ')})`));

  // ── A device at the lab, maintenance late → done; a fault report closed ──
  await p.goto(B + '/service'); await p.waitForSelector('[data-testid="unit-form"]');
  await p.selectOption('select[aria-label="مختبر الجهاز"]', { label: LAB });
  await p.fill('input[aria-label="اسم الجهاز"]', `Analyzer ${stamp}`); await p.fill('input[aria-label="الرقم التسلسلي"]', `SN-${stamp}`);
  await p.locator('[data-testid="unit-form"] input[type=date]').first().fill(ymd(-213));
  await p.click('[data-testid="unit-save"]'); await p.waitForURL(/\/service\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const unitPath = new URL(p.url()).pathname;
  await p.goto(B + '/service');
  ok((await p.getByTestId('service-due').innerText()).includes('متأخرة'), 'maintenance every 6 months: late after 7 months');
  await p.locator('[data-testid="service-due"] li', { hasText: LAB }).getByTestId('service-done').click(); await p.waitForTimeout(1200);
  const next = new Date(`${ymd(0)}T00:00:00Z`); next.setUTCMonth(next.getUTCMonth() + 6);
  await p.goto(B + unitPath);
  ok((await p.getByTestId('unit-next').innerText()).includes(next.toISOString().slice(0, 10)), 'maintenance done today → the next in 6 months');
  await p.fill('input[aria-label="وصف العطل"]', 'خطأ حرارة'); await p.click('[data-testid="ticket-open"]');
  await p.locator('[data-testid="ticket-close"]').waitFor({ timeout: 15000 });
  await p.locator('input[aria-label^="إصلاح T"]').fill('تبديل الحساس'); await p.click('[data-testid="ticket-close"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="visit-list"]')?.textContent?.includes('تبديل الحساس'), null, { timeout: 15000 }).catch(() => {});
  ok((await p.getByTestId('visit-list').innerText()).includes('تبديل الحساس') && (await p.locator('#doc-sheet').first().innerText()).includes(`SN-${stamp}`), 'the fault closed as a repair visit; the device card prints it');

  // ── Receiving with the prices: the sale price starts as the one in use; a change is marked ──
  await p.goto(B + '/receiving'); await p.waitForSelector('[data-testid="receive-form"]');
  await p.selectOption('select[aria-label="مادة الاستلام"]', { label: ITEM });
  const salePrice0 = await p.inputValue('input[aria-label="سعر البيع"]');
  await p.fill('input[aria-label="كمية الاستلام"]', '2'); await p.fill('input[aria-label="كلفة الوحدة"]', '80000');
  await p.fill('input[aria-label="سعر البيع"]', '130000');
  ok(salePrice0 === '100000' && (await p.getByTestId('receive-price-change').innerText()).includes('130,000') && (await p.getByTestId('receive-profit').innerText()).includes('62.5'), 'receiving: the sale price in use to start with, the change marked, profit 62.5% on the purchase');
  await p.click('[data-testid="receive-save"]'); await p.waitForTimeout(1500);
  await p.goto(B + '/inventory');
  ok((await p.locator('tr', { hasText: ITEM }).first().innerText()).includes('130,000'), 'saved after the confirmation: the sale price is 130,000');
  // ── An expired batch: warned at the point of sale, written off, traced ──
  const LZ = `Z-${stamp}`;
  await receive(LZ, ymd(-5), 2);
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
  const asked = []; const onAsk = (d) => asked.push(d.message()); p.on('dialog', onAsk);
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  p.off('dialog', onAsk);
  ok(asked.some((m) => m.includes('منتهية') && m.includes(LZ)), 'the point of sale warned before taking from the expired batch');
  await p.goto(B + '/receiving');
  await p.locator(`[data-testid="lots-list"] tr[data-lot="${LZ}"] [data-testid="lot-dispose"]`).click(); await p.waitForTimeout(1500);
  await p.goto(B + `/lots?q=${encodeURIComponent(LZ)}`); await p.waitForSelector('[data-testid="lot-trace"]');
  ok((await p.getByTestId('lot-trace').innerText()).includes('إتلاف') && (await p.getByTestId('lot-balance').innerText()).includes('0') && (await p.getByTestId('lot-labs').innerText()).includes(LAB), 'إتلاف: the batch written off; the trace shows the lab it reached and balance 0');
  // ── Below cost refused when Settings say so ──
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-entry-prefs"]');
  await p.selectOption('select[aria-label="سعر بيع أقل من الشراء"]', 'block');
  await p.getByTestId('panel-prefs').getByRole('button', { name: 'حفظ', exact: true }).click(); await p.waitForTimeout(800);
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
  await p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]`).locator('input[aria-label="السعر"]').fill('1000').catch(() => {});
  await p.click('[data-testid="pos-save"]'); await p.waitForTimeout(1500);
  ok(new URL(p.url()).pathname === '/pos', 'the point of sale refuses a price under the cost («منع الحفظ»)');
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-entry-prefs"]');
  await p.selectOption('select[aria-label="سعر بيع أقل من الشراء"]', 'warn');
  await p.getByTestId('panel-prefs').getByRole('button', { name: 'حفظ', exact: true }).click(); await p.waitForTimeout(800);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
