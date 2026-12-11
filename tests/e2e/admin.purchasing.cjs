// The admin panel's purchasing (after spir-lab-manager): a supplier with an opening balance, a
// purchase order (by hand and from «اقتراح الشراء»), sent, received in part then in full into stock
// with a batch (weighted cost), the supplier's statement and a payment (out of the cash box), a
// receipt typed with the supplier's name joining its statement, and a draft cancelled.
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
  ok(await p.locator('aside a[href="/suppliers"]').count() === 1 && await p.locator('aside a[href="/purchase-orders"]').count() === 1, 'side menu: suppliers and purchase orders');

  const stamp = Date.now().toString(36);
  const ITEM = `Buy Kit ${stamp}`, SUP = `مورّد الاختبار ${stamp}`;
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('90000'); await f.locator('input[name=cost]').fill('50000'); await f.locator('input[name=quantity]').fill('2');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const stock = async () => { await p.goto(B + '/inventory'); return Number(((await p.locator('tr', { hasText: ITEM }).first().innerText()).match(/(\d+)\s*قطعة/) || [])[1]); };

  // ── A supplier who was owed 100,000 before the panel ──
  await p.goto(B + '/suppliers');
  const sf = p.getByTestId('supplier-form');
  await sf.locator('input[aria-label="اسم المورّد"]').fill(SUP); await sf.locator('input[aria-label="هاتف المورّد"]').fill('07701234567');
  await sf.locator('input[aria-label="الرصيد الافتتاحي"]').fill('100000');
  await sf.getByRole('button', { name: /إضافة مورّد/ }).click();
  const row = p.locator(`tr[data-supplier="${SUP}"]`);
  await row.waitFor({ timeout: 15000 });
  ok(num(await row.getByTestId('supplier-balance').innerText()) === 100000, 'supplier added with its opening balance (100,000)');
  await row.getByRole('link', { name: SUP }).click(); await p.waitForURL(/\/suppliers\/[0-9a-f-]{36}$/);
  const supPath = new URL(p.url()).pathname;

  // ── «اقتراح الشراء» → a purchase order with the item already in ──
  await p.goto(B + '/reorder');
  ok(await p.getByTestId('reorder-to-po').count() === 1, 'reorder: «إنشاء أمر شراء من الاقتراح»');
  await p.goto(B + '/purchase-orders/new?from=reorder'); await p.waitForSelector('[data-testid="po-form"]');
  const picked = await p.locator('[data-testid="po-lines"] select').evaluateAll((ss) => ss.map((s) => s.selectedOptions[0]?.textContent));
  ok(picked.includes(ITEM), 'the order from the suggestion holds the low item');

  // ── A purchase order by hand: 10 kits at 60,000 ──
  await p.goto(B + `/purchase-orders/new?supplier=${supPath.split('/').pop()}`); await p.waitForSelector('[data-testid="po-form"]');
  await p.selectOption('select[aria-label="منتج السطر 1"]', { label: ITEM });
  await p.fill('input[aria-label="كمية السطر 1"]', '10'); await p.fill('input[aria-label="كلفة السطر 1"]', '60000');
  ok(num(await p.getByTestId('po-form-total').innerText()) === 600000, 'the order\'s total as it is filled (600,000)');
  await p.click('[data-testid="po-save"]');
  await p.waitForURL(/\/purchase-orders\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const poPath = new URL(p.url()).pathname;
  const status = async () => (await p.getByTestId('po-status').innerText()).trim();
  const sheet = await p.locator('#doc-sheet').first().innerText();
  ok((await status()).includes('مسودة') && sheet.includes(ITEM) && sheet.includes(SUP) && sheet.includes('600,000'), 'saved as a draft: the sheet for the supplier (print / WhatsApp)');
  await p.click('[data-testid="po-send"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="po-status"]')?.textContent?.includes('أُرسل'), null, { timeout: 15000 });
  ok((await status()).includes('أُرسل'), 'marked as sent to the supplier');

  // ── Received in part: 4 kits into batch L-${stamp} ──
  const rf = p.getByTestId('po-receive');
  await rf.locator(`input[aria-label="المستلم ${ITEM}"]`).fill('4');
  await rf.locator(`input[aria-label="دفعة ${ITEM}"]`).fill(`L-${stamp}`);
  await rf.locator(`input[aria-label="انتهاء ${ITEM}"]`).fill('2030-01-31');
  await p.click('[data-testid="po-receive-save"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="po-status"]')?.textContent?.includes('جزئي'), null, { timeout: 15000 }).catch(() => {});
  ok((await status()).includes('جزئي') && (await p.getByTestId('po-receipts').innerText()).includes(`L-${stamp}`), 'received in part: «استلام جزئي», with its batch');
  // More than is left is refused.
  await p.locator(`[data-testid="po-receive"] input[aria-label="المستلم ${ITEM}"]`).fill('7');
  await p.click('[data-testid="po-receive-save"]'); await p.waitForTimeout(1200);
  ok((await status()).includes('جزئي'), 'more than what is left is refused');
  await p.locator(`[data-testid="po-receive"] input[aria-label="المستلم ${ITEM}"]`).fill('6');
  await p.click('[data-testid="po-receive-save"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="po-status"]')?.textContent?.includes('بالكامل'), null, { timeout: 15000 }).catch(() => {});
  ok((await status()).includes('بالكامل') && await p.getByTestId('po-receive').count() === 0, 'the rest received: «مستلم بالكامل»');
  ok((await stock()) === 12, 'the stock: 2 + 4 + 6 = 12');

  // ── The supplier's statement and a payment of 200,000 in cash ──
  const cash0 = await (async () => { await p.goto(B + '/cashbox'); return num(await p.getByTestId('cashbox-expected').innerText()); })();
  await p.goto(B + supPath);
  ok(num(await p.getByTestId('supplier-due').innerText()) === 700000, 'supplier: 100,000 + 600,000 received = 700,000 owed');
  ok(await p.locator('[data-testid="supplier-statement"] tr[data-kind="receipt"]').count() === 2, 'its statement lists both receipts');
  const pf = p.getByTestId('supplier-pay-form');
  await pf.locator('input[aria-label="مبلغ الدفعة"]').fill('200000');
  await pf.getByRole('button', { name: /تسجيل دفعة/ }).click();
  await p.waitForFunction(() => /500,000|500٬000/.test(document.querySelector('[data-testid="supplier-due"]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
  ok(num(await p.getByTestId('supplier-due').innerText()) === 500000, 'after a payment of 200,000 it is owed 500,000');
  await p.goto(B + '/cashbox');
  ok(cash0 - num(await p.getByTestId('cashbox-expected').innerText()) === 200000 && (await p.getByTestId('cashbox-out').innerText()).includes(SUP), 'the cash payment leaves the daily cash box');

  // ── A receipt typed with the supplier's name joins its statement ──
  await p.goto(B + '/receiving');
  const rcv = p.getByTestId('receive-form');
  await rcv.locator('select[aria-label="منتج الاستلام"]').selectOption({ label: ITEM });
  await rcv.locator('input[aria-label="كمية الاستلام"]').fill('1'); await rcv.locator('input[aria-label="كلفة الوحدة"]').fill('10000');
  await rcv.locator('input[aria-label="المورّد"]').fill(SUP);
  await p.click('[data-testid="receive-save"]'); await p.waitForTimeout(1500);
  await p.goto(B + '/suppliers');
  ok(num(await p.locator(`tr[data-supplier="${SUP}"]`).getByTestId('supplier-balance').innerText()) === 510000, 'a receipt typed with its name joins its statement (510,000)');

  // ── A second order, cancelled while a draft ──
  await p.goto(B + '/purchase-orders/new'); await p.waitForSelector('[data-testid="po-form"]');
  await p.selectOption('select[aria-label="منتج السطر 1"]', { label: ITEM }); await p.fill('input[aria-label="كمية السطر 1"]', '3');
  await p.click('[data-testid="po-save"]'); await p.waitForURL((u) => /\/purchase-orders\/[0-9a-f-]{36}$/.test(u.pathname) && u.pathname !== poPath, { timeout: 20000 });
  await p.click('[data-testid="po-cancel"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="po-status"]')?.textContent?.includes('ملغى'), null, { timeout: 15000 }).catch(() => {});
  ok((await status()).includes('ملغى'), 'a draft order cancelled');
  await p.goto(B + '/purchase-orders?s=received');
  ok(await p.locator(`[data-testid="po-list"] a[href="${poPath}"]`).count() === 1, 'the list filters by status (the received order)');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
