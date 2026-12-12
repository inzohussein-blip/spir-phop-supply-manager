// The admin panel with the sales station's money features (company codes off): a credit invoice
// with a first payment, the lab's balance and a receipt on «الديون والتحصيل», its statement, an
// invoice edited (stock follows the difference), the trash (restore / delete for good), and the
// panel open on the welcome page.
const { B, ok, launch, done, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());

  // The panel is open now (no «قريباً»): its card on the welcome page leads to the sign-in.
  await p.goto(B + '/welcome'); await p.waitForTimeout(800);
  await p.waitForSelector('a[href="/login"]', { timeout: 15000 }).catch(() => {});
  ok(await p.locator('[data-testid="admin-card"]').count() === 0 && await p.locator('a[href="/login"]').count() === 1, 'welcome: the admin panel card opens (codes off: no «قريباً», no lock)');

  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(await p.locator('aside a[href="/debts"]').count() === 1 && await p.locator('aside a[href="/trash"]').count() === 1, 'side menu: «الديون والتحصيل» and «سلة المحذوفات»');

  const stamp = Date.now().toString(36);
  const LAB = `زبون الآجل ${stamp}`, ITEM = `Credit Kit ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة زبون")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first(); // the page may briefly hold two copies while it streams in
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('20');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const stock = async () => Number(((await p.locator('tr', { hasText: ITEM }).first().innerText()).match(/(\d+)\s*قطعة/) || [])[1]);

  // ── A credit invoice of 3 kits (300,000) with 100,000 paid at once ──
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  const card = p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`);
  for (let i = 0; i < 3; i++) await card.getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-pay-credit"]');
  await p.fill('[data-testid="pos-paid-now"]', '100000');
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const salePath = new URL(p.url()).pathname;
  const credit = await p.getByTestId('invoice-credit').innerText();
  ok(credit.includes('فاتورة آجلة') && credit.includes('200,000'), 'credit invoice: 200,000 left after the first payment');

  // ── Debts: the balance, then a receipt of 50,000 ──
  await p.goto(B + '/debts');
  const row = p.locator(`tr[data-lab="${LAB}"]`).first();
  ok((await row.getByTestId('debt-balance').innerText()).includes('200,000'), 'the lab owes 200,000');
  await row.getByTestId('pay-open').click();
  await p.fill('input[aria-label="المبلغ"]', '50000');
  await p.getByTestId('pay-dialog').getByRole('button', { name: 'حفظ الدفعة' }).click();
  await p.waitForFunction((lab) => document.querySelector(`tr[data-lab="${lab}"] [data-testid="debt-balance"]`)?.textContent?.includes('150,000'), LAB, { timeout: 15000 }).catch(() => {});
  ok((await row.getByTestId('debt-balance').innerText()).includes('150,000'), 'after a receipt it owes 150,000');

  // ── Statement ──
  await row.getByRole('link', { name: 'كشف حساب' }).click(); await p.waitForURL(/\/statement\//);
  const st = await p.locator('#doc-sheet').first().innerText();
  ok(st.includes('فاتورة آجلة') && st.includes('سند قبض') && st.includes('150,000'), 'the statement lists the invoice, the receipts and the balance');

  // ── A cash invoice for the same lab prints what it still owes (150,000) under the totals ──
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL((u) => /\/sales\/[0-9a-f-]{36}$/.test(u.pathname) && u.pathname !== salePath, { timeout: 20000 });
  ok((await p.locator('[data-total="ديون سابقة"]').first().innerText()).includes('150,000'), 'the invoice shows the previous debts (150,000) with the totals');
  const box = await p.locator('[data-total="المجموع"]').first().evaluate((el) => el.parentElement.innerText);
  ok(box.indexOf('الإجمالي') >= 0 && box.indexOf('الإجمالي') < box.indexOf('ديون سابقة') && box.indexOf('ديون سابقة') < box.indexOf('المجموع') && (await p.locator('[data-total="المجموع"]').first().innerText()).includes('250,000'),
    'the totals: الإجمالي · الخصم · ديون سابقة, then «المجموع» = 100,000 + 150,000');

  // ── Edit the invoice: 3 → 5 kits; the stock follows, the balance too ──
  await p.goto(B + '/inventory'); const before = await stock();
  await p.goto(B + salePath); await p.click('[data-testid="sale-edit"]'); await p.waitForURL(/\/pos\?edit=/);
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  for (let i = 0; i < 2; i++) await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL((u) => u.pathname === salePath, { timeout: 20000 });
  ok((await p.locator('#doc-sheet').first().innerText()).includes('500,000'), 'edited: the invoice is now 5 kits (500,000)');
  await p.goto(B + '/inventory');
  ok((await stock()) === before - 2, `the stock followed the difference (${before} → ${await stock()})`);
  await p.goto(B + '/debts');
  ok((await p.locator(`tr[data-lab="${LAB}"]`).first().getByTestId('debt-balance').innerText()).includes('350,000'), 'the balance follows the edit (350,000)');

  // ── Trash: delete → the stock comes back; restore; delete for good ──
  const s0 = before - 2;
  await p.goto(B + salePath); await p.click('[data-testid="sale-trash"]'); await p.waitForURL(/\/trash/);
  ok(await p.locator('[data-testid="trash-list"] tbody tr[data-sale]').first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'the invoice is in the trash');
  await p.goto(B + '/inventory');
  ok((await stock()) === s0 + 5, 'its items went back to the stock');
  await p.goto(B + '/sales?status=all');
  ok(await p.locator(`main table tbody a[href="${salePath}"]`).count() === 0, 'a deleted invoice leaves the sales list');
  await p.goto(B + '/trash'); await p.locator('[data-testid="trash-list"] tr', { has: p.locator(`a[href="${salePath}"]`) }).getByTestId('trash-restore').click(); await p.waitForTimeout(1500);
  await p.goto(B + '/inventory');
  ok((await stock()) === s0, 'restored: its items left the stock again');
  await p.goto(B + salePath); await p.click('[data-testid="sale-trash"]'); await p.waitForURL(/\/trash/);
  await p.locator('[data-testid="trash-list"] tr', { has: p.locator(`a[href="${salePath}"]`) }).locator('button[aria-label="حذف نهائي"]').click(); await p.waitForTimeout(1500);
  await p.goto(B + '/trash');
  // Other invoices (from earlier runs on the same database) may be in the trash: this one must not.
  ok(await p.locator(`[data-testid="trash-list"] a[href="${salePath}"]`).count() === 0, 'deleted for good');

  // ── Settings: credit days and trash days ──
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-prefs"]');
  await p.fill('input[aria-label="مدة السداد"]', '45'); await p.getByTestId('panel-prefs').getByRole('button', { name: 'حفظ' }).click();
  await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('[data-testid="panel-prefs"]');
  ok((await p.inputValue('input[aria-label="مدة السداد"]')) === '45', 'settings: the credit days are kept');

  // ── The panel's backup file: saved, and brought back in (nothing is doubled) ──
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="panel-backup"]');
  const [bk] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="panel-backup-download"]')]);
  const dump = JSON.parse(require('node:fs').readFileSync(await bk.path(), 'utf8'));
  ok(dump.app === 'spir-panel-backup' && dump.tables.labs.some((l) => l.name === LAB) && Array.isArray(dump.tables.sales), 'backup: the whole panel in one file');
  await p.setInputFiles('[data-testid="panel-backup-file"]', await bk.path());
  await p.waitForFunction(() => /أُضيف 0 سجل/.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
  ok(/أُضيف 0 سجل/.test(await p.locator('body').innerText()), 'bringing the same file back adds nothing');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
