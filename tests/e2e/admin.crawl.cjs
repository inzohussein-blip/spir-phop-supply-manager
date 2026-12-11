// The full admin panel (company codes off): sign in, then every page and the record pages open
// without a server error or a page error; a lab, an item and a sale are saved through the server
// actions; the company's name and logo (Settings) show on the panel, the invoice and the sign-in page.
const { B, ok, launch, done, settled } = require('./lib.cjs');
const routes = ['/', '/pos', '/sales', '/labs', '/inventory', '/devices', '/reports', '/authorizations', '/authorizations/new',
  '/users', '/audit', '/settings', '/debts', '/trash', '/quotes', '/returns', '/pricing', '/today', '/analysis', '/receiving', '/stocktake', '/reorder', '/service', '/forecast', '/rep', '/cashbox', '/expenses', '/profit', '/stock-value', '/suppliers', '/purchase-orders', '/purchase-orders/new', '/purchase-orders/new?from=reorder', '/deliveries', '/calendar', '/calendar?v=day', '/staff', '/approvals', '/approvals?s=', '/insights', '/tools', '/import', '/history', '/stations-link'];
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(!p.url().includes('/login'), 'admin signs in');
  const bad = [];
  const visit = async (r) => {
    const res = await p.goto(B + r, { waitUntil: 'domcontentloaded' });
    if (!res || res.status() >= 500 || p.url().includes('/login')) bad.push(`${r} → ${res ? res.status() : 'no reply'}${p.url().includes('/login') ? ' (sent to login)' : ''}`);
  };
  for (const r of routes) await visit(r);
  ok(bad.length === 0, `${routes.length} admin pages open` + (bad.length ? ': ' + bad.join(', ') : ''));

  // Saving works (server actions): a lab, an item with a new device, a sale with a free item.
  const stamp = Date.now().toString(36);
  const LABNAME = `زبون فحص اللوحة ${stamp}`, ITEM = `Panel Kit ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة زبون")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LABNAME); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  ok(await p.locator('tr', { hasText: LABNAME }).first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'lab saved in the database');
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first(); // the page may briefly hold two copies while it streams in
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=discount_pct]').fill('10');
  await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('10');
  await f.getByRole('button', { name: 'إضافة' }).click();
  ok(await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 }).then(() => true, () => false), 'item saved with its device');
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LABNAME) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  const card = p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`);
  await card.getByRole('button', { name: /إضافة/ }).click(); await card.getByRole('button', { name: /إضافة/ }).click();
  await card.getByRole('button', { name: /Free/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const salePath = new URL(p.url()).pathname;
  const inv = await p.locator('#doc-sheet').first().innerText();
  ok(inv.includes(LABNAME) && inv.includes('مجاني FREE') && inv.includes('180,000'), 'sale saved: the invoice with the free item and the net');
  await p.goto(B + '/inventory');
  ok(/\b7 قطعة/.test(await p.locator('tr', { hasText: ITEM }).first().innerText()), 'stock went down by 3 (free included)');
  await p.goto(B + '/reports?from=&to=');
  ok((await p.locator('#doc-sheet').first().innerText()).includes(LABNAME), 'the report counts the sale');
  await p.goto(B + '/?range=all');
  ok((await p.locator('main').innerText()).includes(`Device ${stamp}`), 'the dashboard shows the device');

  // An authorization letter, then the record pages behind the lists.
  await p.goto(B + '/authorizations/new');
  await p.fill('[data-testid="letter-form"] input[name=recipient]', 'متجر اللوحة');
  await p.fill('[data-testid="letter-form"] input[name=authorized_name]', 'مخوّل اللوحة');
  await p.click('[data-testid="letter-form"] button:has-text("حفظ")');
  await p.waitForURL(/\/authorizations\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const letterPath = new URL(p.url()).pathname;
  bad.length = 0;
  for (const r of [salePath, letterPath]) await visit(r);
  ok(bad.length === 0, 'record pages open (invoice, letter)' + (bad.length ? ': ' + bad.join(', ') : ''));

  // The company's own name and logo (Settings): on the panel, the invoice and the sign-in page.
  const NAME = 'شركة النور للتجهيزات';
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGOI0mr6D8IMMAYARDgIFbiRq5wAAAAASUVORK5CYII=', 'base64');
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="set-company"]', { timeout: 15000 });
  await p.fill('[data-testid="set-company"]', NAME);
  await p.click('[data-testid="settings-save"]'); await p.waitForSelector('text=حُفظت الإعدادات', { timeout: 15000 });
  await p.setInputFiles('input[type=file][aria-label="شعار الشركة"]', { name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await p.waitForSelector('text=حُفظت الصورة', { timeout: 15000 });
  await p.reload(); await p.waitForSelector('[data-testid="lab-name"]', { timeout: 15000 });
  ok((await p.locator('[data-testid="lab-name"]').innerText()).includes(NAME), 'panel: the company\'s own name in the side menu');
  ok(((await p.locator('[data-testid="lab-mark"]').first().getAttribute('src')) || '').startsWith('data:image/'), 'panel: its own logo');
  await p.goto(B + salePath);
  ok((await p.locator('#doc-sheet').first().innerText()).includes(NAME) && await p.locator('#doc-sheet header img').count() >= 1, 'invoice: the company\'s name and logo');
  const lctx = await b.newContext(); const lp = await lctx.newPage();
  await lp.goto(B + '/login'); await lp.waitForSelector('[data-testid="login-lab-name"]', { timeout: 15000 });
  ok((await lp.locator('[data-testid="login-lab-name"]').innerText()).includes(NAME), 'sign-in page: the company\'s name');
  await lctx.close();
  // Back to the defaults.
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="set-company"]', { timeout: 15000 });
  await p.fill('[data-testid="set-company"]', '');
  await p.click('[data-testid="settings-save"]'); await p.waitForSelector('text=حُفظت الإعدادات', { timeout: 15000 });
  await p.click('button:has-text("إزالة")'); await p.waitForSelector('text=أُزيلت الصورة', { timeout: 15000 });
  await p.reload(); await p.waitForSelector('[data-testid="lab-name"]', { timeout: 15000 });
  ok((await p.locator('[data-testid="lab-name"]').innerText()).includes('شركة سبير للتجهيزات التجميلية') && await p.locator('[data-testid="lab-mark"]').count() === 0, 'back to the default name and mark');

  // Cancelling an invoice returns its items.
  await p.goto(B + salePath); await p.getByRole('button', { name: /إلغاء الفاتورة/ }).click();
  let back = false;
  for (let i = 0; i < 10 && !back; i++) {
    await p.waitForTimeout(1000);
    await p.goto(B + '/inventory');
    back = /\b10 قطعة/.test(await p.locator('tr', { hasText: ITEM }).first().innerText());
  }
  ok(back, 'a cancelled invoice returns its items');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
