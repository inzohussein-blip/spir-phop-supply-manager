// The admin panel's printed invoice like the sales station's: its columns and order, how free
// items and the discount print, the amount in words, and an 80 mm receipt (Settings).
const { B, ok, launch, done, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = settled(await ctx.newPage());
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  const save = async () => { await p.locator('[data-testid="panel-prefs"] > div:last-child button').click(); await p.waitForTimeout(1200); };
  const defaults = async () => {
    await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-invoice-prefs"]', { timeout: 20000 });
    await p.selectOption('[data-testid="panel-paper"]', 'A4'); await p.uncheck('[data-testid="panel-words"]');
    await p.check('[data-testid="panel-invoice-prefs"] [data-testid="col-device"]'); await p.selectOption('[data-testid="panel-disc-show"]', 'auto');
    await save();
  };
  await defaults();
  const stamp = Date.now().toString(36);
  const LAB = `مختبر الطباعة ${stamp}`, ITEM = `Print Kit ${stamp}`, DEV = `Print Device ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog'); await d.locator('input[name=name]').fill(LAB); await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(DEV);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('20');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  for (let i = 0; i < 2; i++) await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const sale = new URL(p.url()).pathname;
  ok(await p.getByTestId('invoice-words').count() === 0 && (await p.locator('#doc-sheet thead').first().innerText()).includes('الجهاز'), 'as before by default: no words, the device column');

  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-invoice-prefs"]', { timeout: 20000 });
  await p.check('[data-testid="panel-words"]');
  await p.uncheck('[data-testid="panel-invoice-prefs"] [data-testid="col-device"]');
  await p.selectOption('[data-testid="panel-disc-show"]', 'net');
  await save();
  await p.goto(B + sale); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  const words = await p.getByTestId('invoice-words').innerText().catch(() => '');
  ok(words.includes('مئتا ألف'), `the amount in words under the total (${words})`);
  ok(!(await p.locator('#doc-sheet thead').first().innerText()).includes('الجهاز'), 'the device column hidden from Settings');

  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-invoice-prefs"]', { timeout: 20000 });
  await p.selectOption('[data-testid="panel-paper"]', '80mm');
  await save();
  await p.goto(B + sale); await p.waitForSelector('[data-testid="receipt-line"]', { timeout: 20000 });
  ok(await p.getByTestId('receipt-line').count() >= 1 && await p.getByTestId('receipt-words').count() === 1, 'an 80 mm receipt, with the amount in words');
  // The page is as long as the receipt (a page size is two lengths).
  await p.waitForFunction(() => [...document.querySelectorAll('style')].some((s) => /size: 80mm (?!297mm)\d+mm/.test(s.textContent)), null, { timeout: 10000 }).catch(() => {});
  ok(/size: 80mm (?!297mm)\d+mm/.test(await p.content()), 'printed on an 80 mm roll, as long as the receipt');
  await defaults(); // back to the defaults, for the other tests
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
