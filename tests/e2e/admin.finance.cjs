// The admin panel's money pages (after spir-lab-manager): the daily cash box (in, out, the cash
// expected, a closing with its difference, reopened by the admin), the expenses, the profit and loss
// statement, and the stock valuation.
const { B, ok, launch, done, settled } = require('./lib.cjs');
const num = (t) => Number(String(t).replace(/[^\d-]/g, '')) || 0;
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
  ok(['/cashbox', '/expenses', '/profit', '/stock-value'].every(Boolean) && await p.locator('aside a[href="/cashbox"]').count() === 1 && await p.locator('aside a[href="/expenses"]').count() === 1
    && await p.locator('aside a[href="/profit"]').count() === 1 && await p.locator('aside a[href="/stock-value"]').count() === 1, 'side menu: the cash box, expenses, profit and loss, stock valuation');

  const stamp = Date.now().toString(36);
  const LAB = `مختبر الصندوق ${stamp}`, ITEM = `Cash Kit ${stamp}`, CAT = `اختبار ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('10');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });

  const expected = async () => { await p.goto(B + '/cashbox'); await p.waitForSelector('[data-testid="cashbox-expected"]'); return num(await p.getByTestId('cashbox-expected').innerText()); };
  const e0 = await expected();

  // ── A cash invoice of 2 kits (200,000) ──
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  const card = p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`);
  for (let i = 0; i < 2; i++) await card.getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });

  const e1 = await expected();
  ok(e1 - e0 === 200000 && (await p.getByTestId('cashbox-in').innerText()).includes(LAB), 'cash box: the cash invoice is in, the cash expected +200,000');

  // ── An expense from the cash box ──
  const form = p.getByTestId('expense-form');
  await form.locator('input[aria-label="البيان"]').fill('إيجار المخزن');
  await form.locator('input[aria-label="المبلغ"]').fill('50000');
  await form.locator('input[aria-label="التصنيف"]').fill(CAT);
  await form.getByRole('button', { name: /إضافة مصروف/ }).click();
  await p.waitForFunction(() => document.querySelector('[data-testid="cashbox-out"]')?.textContent?.includes('إيجار المخزن'), null, { timeout: 15000 });
  const e2 = await expected();
  ok(e1 - e2 === 50000, 'an expense paid from the drawer: the cash expected −50,000');

  // ── Closing: 10,000 short ──
  await p.fill('[data-testid="cashbox-close"] input[aria-label="المعدود نقداً"]', String(e2 - 10000));
  await p.click('[data-testid="cashbox-close"] button[type="submit"]');
  await p.waitForSelector('[data-testid="cashbox-closed"]', { timeout: 15000 });
  ok(num(await p.getByTestId('cashbox-diff').innerText()) === -10000 && (await p.getByTestId('cashbox-state').innerText()).includes('مغلق') && await p.getByTestId('expense-form').count() === 0,
    'closed with the cash counted: a difference of −10,000, and no more expenses that day');
  ok((await p.getByTestId('cashbox-days').innerText()).includes('فرق'), 'the month lists the day with its difference');
  await p.click('[data-testid="cashbox-reopen"]');
  await p.waitForSelector('[data-testid="cashbox-close"]', { timeout: 15000 });
  ok((await p.getByTestId('cashbox-state').innerText()).includes('مفتوح'), 'the admin reopens the day');

  // ── Expenses page ──
  await p.goto(B + '/expenses?c=' + encodeURIComponent(CAT)); await p.waitForSelector('[data-testid="expenses-list"]');
  ok(num(await p.getByTestId('expenses-total').innerText()) === 50000 && await p.locator('[data-testid="expenses-list"] tr[data-expense="إيجار المخزن"]').count() === 1, 'expenses: the month\'s list by category');

  // ── Profit and loss ──
  await p.goto(B + '/profit'); await p.waitForSelector('[data-testid="profit-statement"]');
  const st = await p.getByTestId('profit-statement').innerText();
  ok(st.includes(`− ${CAT}`) && st.includes('50,000') && st.includes('صافي الربح'), 'profit and loss: the expense comes off as its own line');
  ok((await p.getByTestId('profit-months').innerText()).includes(new Date().toISOString().slice(0, 7)), 'the year month by month');

  // ── Stock valuation: 8 kits left × 60,000 ──
  await p.goto(B + '/stock-value'); await p.waitForSelector('[data-testid="stock-value-items"]');
  ok((await p.locator(`[data-testid="stock-value-items"] tr[data-item="${ITEM}"]`).innerText()).includes('480,000'), 'stock valuation: 8 × 60,000 = 480,000');
  ok(num(await p.getByTestId('stock-value-total').innerText()) >= 480000, 'the total holds it');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
