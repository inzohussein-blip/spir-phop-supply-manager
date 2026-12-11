// More of the sales station in the admin panel: a lab's own price and a promotion (10 + 1) on the
// point of sale, a quotation that takes nothing from the stock and becomes an invoice, and a partial
// return (back to the stock, off the report).
const { B, ok, launch, done, settled } = require('./lib.cjs');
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
  ok(['/quotes', '/returns', '/pricing'].every(Boolean) && await p.locator('aside a[href="/quotes"]').count() === 1 && await p.locator('aside a[href="/returns"]').count() === 1 && await p.locator('aside a[href="/pricing"]').count() === 1, 'side menu: quotations, returns, special prices');

  await Promise.all([p.waitForURL(/\/welcome/, { timeout: 20000 }), p.click('[data-testid="panel-home"]')]);
  ok(new URL(p.url()).pathname === '/welcome', '«الصفحة الرئيسية» at the bottom of the panel\'s menu opens the welcome page');
  // …and back in: the admin card leads straight into the panel (still signed in, no sign-in form).
  await p.waitForSelector('a[href="/login"]', { timeout: 15000 });
  await Promise.all([p.waitForURL((u) => !['/welcome', '/login'].includes(u.pathname), { timeout: 20000 }), p.click('a[href="/login"]')]);
  ok(await p.locator('aside a[href="/quotes"]').first().waitFor({ timeout: 20000 }).then(() => true, () => false) && await p.locator('[data-testid="panel-home"]').count() >= 1,
    'from the welcome page, the admin card goes back into the panel — with its menu and «خروج» (signed in)');
  const stamp = Date.now().toString(36);
  const LAB = `مختبر العروض ${stamp}`, ITEM = `Promo Kit ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first(); // the page may briefly hold two copies while it streams in
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('50');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const stock = async () => { await p.goto(B + '/inventory'); return Number(((await p.locator('tr', { hasText: ITEM }).first().innerText()).match(/(\d+)\s*كت/) || [])[1]); };

  // ── A special price for the lab, and a promotion 10 + 1 ──
  await p.goto(B + '/pricing');
  await p.selectOption('select[aria-label="المختبر"]', { label: LAB }); // a plain GET form: wait for the whole page (it streams in) before touching the table
  await Promise.all([p.waitForURL(/[?&]lab=/, { waitUntil: 'load', timeout: 30000 }), p.getByRole('button', { name: 'عرض', exact: true }).click()]);
  await p.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), null, { timeout: 15000 }).catch(() => {});
  await p.waitForSelector('[data-testid="lab-prices"]');
  const cell = p.locator(`input[aria-label="سعر خاص ${ITEM}"]`);
  await cell.fill('80000'); await cell.blur(); await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('[data-testid="lab-prices"]');
  ok((await p.inputValue(`input[aria-label="سعر خاص ${ITEM}"]`)) === '80000', 'a special price kept for the lab');
  await p.selectOption('select[aria-label="هدف العرض"]', { label: ITEM });
  await p.fill('input[aria-label="اشترِ"]', '10'); await p.fill('input[aria-label="مجاناً"]', '1');
  await p.click('button:has-text("إضافة العرض")'); await p.waitForTimeout(800);
  ok((await p.getByTestId('promo-list').innerText()).includes('10 + 1'), 'a promotion 10 + 1');

  // ── Point of sale: the lab's price, then 10 kits → 1 free; saved as a quotation ──
  const s0 = await stock();
  await p.goto(B + '/pos?new=quote');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).first().click();
  const line = p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]:not([data-free])`);
  ok((await line.locator('input[aria-label="السعر"]').inputValue()) === '80000' && await line.getByTestId('pos-special').count() === 1, 'the point of sale uses the lab\'s own price');
  await line.locator('input[aria-label="الكمية"]').fill('10');
  const promo = p.locator(`[data-testid="pos-line"][data-promo="1"]`);
  ok(await promo.count() === 1 && (await promo.locator('input[aria-label="الكمية"]').inputValue()) === '1', 'the promotion adds 1 free for 10');
  ok(await p.getByTestId('pos-mode-quote').getAttribute('class').then((c) => c.includes('bg-brand')), 'opened in quotation mode (?new=quote)');
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/quotes\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const quotePath = new URL(p.url()).pathname;
  const qdoc = await p.locator('#doc-sheet').first().innerText();
  ok(qdoc.includes('عرض سعر') && qdoc.includes('800,000'), 'the quotation prints as «عرض سعر» (800,000)');
  ok((await stock()) === s0, 'a quotation takes nothing from the stock');

  // ── Quotation → invoice ──
  await p.goto(B + quotePath); await p.click('[data-testid="quote-convert"]'); await p.waitForURL(/\/pos\?quote=/, { waitUntil: 'load' });
  // the point of sale streams in: wait until the page settled before counting its lines
  await p.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]') && document.querySelectorAll('[data-testid="pos-line"]').length === 2, null, { timeout: 30000 }).catch(() => {});
  ok(await p.locator('[data-testid="pos-line"]').count() === 2, 'the invoice opens with the quotation\'s lines');
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const salePath = new URL(p.url()).pathname;
  ok((await p.locator('#doc-sheet').first().innerText()).includes('800,000'), 'converted: an invoice of 800,000');
  ok((await stock()) === s0 - 11, 'the invoice took 11 kits (10 + 1 free)');
  await p.goto(B + '/quotes');
  ok((await p.locator(`tr[data-quote="${LAB}"]`).first().innerText()).includes('تحوّل إلى فاتورة'), 'the quotation closed as «تحوّل إلى فاتورة»');

  // ── Partial return: 2 kits back ──
  await p.goto(B + salePath); await p.click('[data-testid="return-open"]');
  await p.getByTestId('return-dialog').locator(`input[aria-label="مرتجع ${ITEM}"]`).first().fill('2');
  await p.getByTestId('return-dialog').getByRole('button', { name: 'حفظ المرتجع' }).click();
  await p.waitForURL(/\/returns/, { timeout: 20000 });
  ok((await p.getByTestId('returns-list').innerText()).includes('160,000'), 'a return of 2 kits (160,000)');
  ok((await stock()) === s0 - 9, 'the 2 kits went back to the stock');
  await p.goto(B + salePath);
  ok(await p.getByTestId('invoice-returns').count() === 1 && await p.getByTestId('sale-edit').count() === 0, 'the invoice lists its return and can no longer be edited');
  await p.goto(B + '/reports?from=&to=');
  ok((await p.locator('#doc-sheet').first().innerText()).includes('المرتجعات'), 'the accounts report shows the returns');

  // ── Undo the return ──
  await p.goto(B + '/returns');
  await p.locator('[data-testid="returns-list"] button[aria-label="حذف المرتجع"]').first().click(); await p.waitForTimeout(1500);
  ok((await stock()) === s0 - 11, 'deleting the return takes the kits out again');

  // ── The point of sale: the lab's last invoice and usual items, Enter, a discount on all, under cost, put aside ──
  await p.goto(B + '/pos'); await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.waitForSelector('[data-testid="pos-repeat"]', { timeout: 15000 });
  ok(await p.locator(`[data-testid="pos-fav"][data-name="${ITEM}"]`).count() === 1, 'the lab\'s usual items show as quick buttons');
  await p.click('[data-testid="pos-repeat"]');
  const paid = p.locator(`[data-testid="pos-line"][data-name="${ITEM}"]:not([data-free])`);
  ok((await paid.locator('input[aria-label="الكمية"]').inputValue()) === '10' && await p.locator('[data-testid="pos-line"][data-promo="1"]').count() === 1, 'its last invoice repeated (10, and the promotion\'s free one)');
  await p.fill('[data-testid="pos-item-search"]', ITEM); await p.press('[data-testid="pos-item-search"]', 'Enter');
  ok((await paid.locator('input[aria-label="الكمية"]').inputValue()) === '11' && (await p.inputValue('[data-testid="pos-item-search"]')) === '', 'Enter in the search adds the first item');
  await p.fill('[data-testid="pos-all-discount"] input[aria-label="خصم الفاتورة"]', '10'); await p.click('[data-testid="pos-all-discount-apply"]');
  ok((await paid.locator('input[aria-label="الخصم"]').inputValue()) === '10', 'a 10% discount on the whole invoice reaches the paid lines');
  await paid.locator('input[aria-label="السعر"]').fill('50000');
  ok(await paid.getByTestId('pos-below-cost').count() === 1, 'a price under the cost (60,000) is flagged');
  await paid.locator('input[aria-label="السعر"]').fill('80000');
  await p.click('[data-testid="pos-hold"]');
  ok(await p.locator('[data-testid="pos-line"]').count() === 0 && await p.getByTestId('pos-drafts').count() === 1, 'the invoice is put aside and the cart is clear');
  await p.click('[data-testid="pos-draft-resume"]');
  ok((await p.getByTestId('pos-lab').innerText()).includes(LAB) && (await paid.locator('input[aria-label="الكمية"]').inputValue()) === '11' && await p.getByTestId('pos-drafts').count() === 0, 'resumed as it was');
  // A quotation put aside comes back as a quotation, even when resumed from invoice mode.
  await p.click('[data-testid="pos-mode-quote"]'); await p.click('[data-testid="pos-hold"]');
  await p.click('[data-testid="pos-mode-invoice"]');
  await p.click('[data-testid="pos-draft-resume"]');
  ok(await p.getByTestId('pos-mode-quote').getAttribute('class').then((c) => c.includes('bg-brand')) && await p.locator('[data-testid="pos-line"]').count() > 0, 'a quotation put aside is resumed as a quotation');

  // ── Return: the whole invoice in one press, then one item from the returns page's search ──
  await p.goto(B + salePath); await p.click('[data-testid="return-open"]');
  await p.getByTestId('return-all').click();
  ok((await p.getByTestId('return-total').innerText()).includes('2 مادة'), '«إرجاع الفاتورة كاملة» picks every line');
  await p.getByTestId('return-clear').click();
  ok((await p.getByTestId('return-total').innerText()).includes('0 مادة'), 'and «مسح» clears them');
  await p.goto(B + '/returns'); await p.fill('[data-testid="return-find"]', LAB); await p.press('[data-testid="return-find"]', 'Enter');
  await p.waitForSelector('[data-testid="return-found"] li', { timeout: 15000 });
  await p.locator('[data-testid="return-found"] [data-testid="return-open"]').first().click();
  await p.getByTestId('return-dialog').locator('[data-return-line]:not(:has-text("مجاني"))').first().getByTestId('return-pick').check();
  ok((await p.getByTestId('return-total').innerText()).includes('800,000'), 'a whole line picked by its box: 10 × 80,000 = 800,000');
  await p.getByTestId('return-dialog').getByRole('button', { name: 'حفظ المرتجع' }).click();
  await p.waitForFunction(() => !document.querySelector('[data-testid="return-dialog"]'), null, { timeout: 20000 });
  // The search results follow the saved return: only the free kit is left to give back.
  await p.waitForSelector('[data-testid="return-found"] li[data-left="1"]', { timeout: 15000 });
  await p.locator('[data-testid="return-found"] [data-testid="return-open"]').first().click();
  ok(await p.getByTestId('return-dialog').locator('[data-return-line]').count() === 1 && (await p.getByTestId('return-dialog').innerText()).includes('مجاني'), 'after the return, the search shows what is still left (the free kit only)');
  await p.keyboard.press('Escape');
  await p.goto(B + '/returns');
  ok((await p.locator('[data-testid="returns-list"] tr', { hasText: LAB }).first().innerText()).includes('800,000'), 'the return started from the returns page is listed');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
