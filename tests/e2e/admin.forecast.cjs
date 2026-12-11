// The admin panel's «توقّع حاجة المختبرات» and «طلب مندوب»: a lab buying an item every 10 days is
// expected today; from the forecast the rep opens the order with the usual quantity, sends it, and
// it arrives as an open quotation marked as the rep's, turned into an invoice at the point of sale.
const { B, ok, launch, done, ymdBaghdad: ymd, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());

  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(await p.locator('aside a[href="/forecast"]').count() === 1 && await p.locator('aside a[href="/rep"]').count() === 1, 'side menu: forecast and rep order');

  const stamp = Date.now().toString(36);
  const LAB = `مختبر الإيقاع ${stamp}`, ITEM = `Rhythm Kit ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('100');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const stock = async () => { await p.goto(B + '/inventory'); return Number(((await p.locator('tr', { hasText: ITEM }).first().innerText()).match(/(\d+)\s*كت/) || [])[1]); };

  // ── Three invoices of 3 kits, 10 days apart ──
  for (const days of [-30, -20, -10]) {
    await p.goto(B + '/pos');
    await p.getByRole('button', { name: new RegExp(LAB) }).click();
    await p.fill('[data-testid="pos-item-search"]', ITEM);
    await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
    await p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]`).locator('input[aria-label="الكمية"]').fill('3');
    await p.fill('[data-testid="pos-date"]', ymd(days));
    await p.click('[data-testid="pos-save"]');
    await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  }

  // ── The forecast: every 10 days, 3 usually, expected today ──
  await p.goto(B + '/forecast');
  const row = p.locator(`[data-testid="forecast-soon"] tr[data-row="${LAB}|${ITEM}"]`).first();
  await row.waitFor({ timeout: 15000 }).catch(() => {});
  const txt = await row.innerText().catch(() => '');
  ok(txt.includes('10 يوم') && txt.includes('اليوم'), `forecast: every 10 days, expected today (${txt.replace(/\s+/g, ' ')})`);

  // ── The rep takes the order from there ──
  const s0 = await stock();
  await p.goto(B + '/forecast');
  await p.locator(`[data-testid="forecast-soon"] tr[data-row="${LAB}|${ITEM}"]`).first().getByTestId('forecast-order').click();
  await p.waitForURL(/\/rep\?/, { timeout: 15000 });
  await p.waitForFunction(() => /300,000/.test(document.querySelector('[data-testid="rep-total"]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  ok((await p.getByTestId('rep-total').innerText()).includes('300,000'), 'the order opens with the lab and its usual 3 kits (300,000)');
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب الشمال');
  await p.click('[data-testid="rep-send"]');
  await p.waitForSelector('[data-testid="rep-sent"]', { timeout: 20000 });
  ok(true, 'sent');
  ok((await stock()) === s0, 'nothing left the stock yet');
  await p.goto(B + '/quotes');
  const q = p.locator(`tr[data-quote="${LAB}"]`).first();
  ok((await q.getByTestId('quote-rep').innerText()).includes('مندوب الشمال'), 'it arrives in «عروض الأسعار» as the rep\'s order');

  // ── Turned into an invoice ──
  await q.locator('a[href^="/quotes/"]').first().click(); await p.waitForURL(/\/quotes\/[0-9a-f-]{36}$/);
  await p.click('[data-testid="quote-convert"]'); await p.waitForURL(/\/pos\?quote=/);
  await p.waitForFunction(() => document.querySelectorAll('[data-testid="pos-line"]').length >= 1, null, { timeout: 15000 }).catch(() => {});
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  ok((await stock()) === s0 - 3, 'the invoice takes the 3 kits');

  // ── The panel's authorization letter: the fuller letter, cancel, issue again ──
  await p.goto(B + '/authorizations/new'); await p.waitForSelector('[data-testid="letter-form"]', { timeout: 20000 });
  const lf = p.getByTestId('letter-form');
  await lf.locator('input[name=recipient]').fill('مذخر اللوحة الكامل');
  await lf.locator('select[name=from_gov]').selectOption('بغداد'); await lf.locator('select[name=to_gov]').selectOption('النجف');
  await lf.locator('input[name=authorized_name]').fill('سائق اللوحة'); await lf.locator('input[name=plate]').fill('نجف 555');
  await lf.locator('input[aria-label="المادة 1"]').fill(ITEM); await lf.locator('input[aria-label="الكمية 1"]').fill('4');
  await lf.getByRole('button', { name: /حفظ/ }).click();
  await p.waitForURL(/\/authorizations\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const lt = await p.locator('#doc-sheet').first().innerText();
  ok(lt.includes('من محافظة بغداد إلى محافظة النجف') && lt.includes('نجف 555') && lt.includes(ITEM) && lt.includes('يسري هذا التخويل'), 'panel letter: route, plate, items and validity');
  await p.click('[data-testid="letter-cancel"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="letter-view-state"]')?.textContent?.includes('ملغى'), null, { timeout: 15000 }).catch(() => {});
  ok(await p.locator('[data-testid="letter-cancelled"]').count() === 1, 'panel letter: cancelled, «ملغى» across the page');
  const first = p.url();
  await p.click('[data-testid="letter-reissue"]'); await p.waitForURL((u) => /\/authorizations\/[0-9a-f-]{36}$/.test(u.pathname) && u.href !== first, { timeout: 20000 });
  ok((await p.getByTestId('letter-view-state').innerText()).includes('ساري'), 'panel letter: issued again, in force');
  await p.goto(B + '/authorizations?state=cancelled');
  ok(await p.locator('tr', { hasText: 'مذخر اللوحة الكامل' }).count() >= 1, 'panel letters: filtered by state');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
