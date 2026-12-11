// The admin panel's «مندوب» role: the account opens «طلب مندوب» only (every other page, typed or
// fetched as the app moves between pages, leads back to it), sends orders in its own name at the
// company's prices, and sees only its own orders. A forged sign-in opens nothing; a changed role
// asks for a new sign-in.
const { B, ok, launch, done, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const admin = settled(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
  const errs = [];
  admin.on('pageerror', (e) => errs.push(`${admin.url()} ${e.message.slice(0, 140)}`));
  admin.on('dialog', (d) => d.accept());
  const login = async (p, user, pass) => {
    await p.goto(B + '/login');
    await p.fill('input[name="username"]', user); await p.fill('input[name="password"]', pass);
    await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  };
  await login(admin, 'admin', 'admin123');

  const stamp = Date.now().toString(36);
  const LAB = `مختبر المندوب ${stamp}`, ITEM = `Rep Role Kit ${stamp}`, USER = `rep${stamp}`, NAME = `مندوب الجنوب ${stamp}`;
  await admin.goto(B + '/labs'); await admin.click('button:has-text("إضافة مختبر")');
  const d = admin.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB);
  await d.getByRole('button', { name: 'حفظ' }).click();
  await admin.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await admin.goto(B + '/inventory');
  const f = admin.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('50');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await admin.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });

  // ── The admin adds a «مندوب» account ──
  await admin.goto(B + '/users');
  await admin.fill('input[name="full_name"]', NAME); await admin.fill('input[name="username"]', USER); await admin.fill('input[name="password"]', 'rep-pass-1');
  await admin.selectOption('select[name="role"]', 'rep');
  await admin.getByRole('button', { name: 'إضافة' }).click();
  await admin.locator('tr', { hasText: USER }).first().waitFor({ timeout: 15000 }).catch(() => {});
  ok(await admin.locator('tr', { hasText: USER }).count() >= 1, 'a «مندوب» account added');

  // ── The rep signs in: only «طلب مندوب» ──
  const repCtx = await b.newContext({ viewport: { width: 420, height: 860 } });
  const rep = await repCtx.newPage();
  rep.on('pageerror', (e) => errs.push(`${rep.url()} ${e.message.slice(0, 140)}`));
  await login(rep, USER, 'rep-pass-1');
  await rep.waitForURL(/\/rep$/, { timeout: 15000 }).catch(() => {});
  ok(new URL(rep.url()).pathname === '/rep', `the rep lands on «طلب مندوب» (${rep.url()})`);
  // (the «الصفحة الرئيسية» link at the bottom is not a page of the panel)
  const links = await rep.locator('aside a[href^="/"]:not([data-testid="panel-home"])').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  ok(links.length <= 1 && links.every((h) => h === '/rep'), `its menu holds «طلب مندوب» only (${links.join(' ')})`);
  let blocked = 0;
  for (const path of ['/', '/today', '/sales', '/debts', '/labs', '/inventory', '/quotes', '/users', '/statement/x', '/no-such-page']) {
    await rep.goto(B + path);
    if (new URL(rep.url()).pathname === '/rep') blocked++;
  }
  ok(blocked === 10, `every other page leads back to «طلب مندوب» (${blocked}/10)`);
  // The app's own page fetch (moving between pages) is turned back too.
  const rsc = await rep.evaluate(async () => { const r = await fetch('/today', { headers: { RSC: '1' } }); return new URL(r.url).pathname; });
  ok(rsc === '/rep', `a page fetched by the app is turned back as well (${rsc})`);

  // ── An order in its own name, at the company's price ──
  await rep.goto(B + '/rep');
  // The page settles to one copy (a navigation can show the old and new one for a moment).
  await rep.waitForFunction(() => document.querySelectorAll('[data-testid="rep-me"]').length === 1, null, { timeout: 15000 });
  ok((await rep.getByTestId('rep-me').innerText()).includes(NAME) && await rep.locator('input[aria-label="اسم المندوب"]').count() === 0, 'the order carries the rep\'s own name (not typed)');
  await rep.selectOption('[data-testid="rep-lab"]', { label: LAB });
  await rep.fill('input[aria-label="بحث المواد"]', ITEM);
  await rep.click(`button[aria-label="إضافة ${ITEM}"]`); await rep.click(`button[aria-label="إضافة ${ITEM}"]`);
  await rep.click('[data-testid="rep-send"]');
  await rep.waitForSelector('[data-testid="rep-sent"]', { timeout: 20000 });
  ok(await rep.locator('[data-testid="rep-sent"] a[href^="/quotes/"]').count() === 0, 'sent — with no link into «عروض الأسعار»');

  await admin.goto(B + '/quotes');
  const q = admin.locator(`tr[data-quote="${LAB}"]`).first();
  await q.waitFor({ timeout: 15000 }).catch(() => {});
  const qt = await q.innerText().catch(() => '');
  ok(qt.includes(NAME) && qt.includes('200,000'), `it arrives as the rep's order of 2 kits (200,000) (${qt.replace(/\s+/g, ' ')})`);

  // ── A forged sign-in opens nothing ──
  const forged = await b.newContext();
  await forged.addCookies([{ name: 'lab_session', value: 'forged.token.value', url: B }]);
  const fp = await forged.newPage();
  await fp.goto(B + '/today');
  ok(!['/today'].includes(new URL(fp.url()).pathname), `a forged sign-in does not open the panel (${new URL(fp.url()).pathname})`);
  await forged.close();

  // ── A changed role: the rep signs in again ──
  await admin.goto(B + '/users');
  const row = admin.locator('tr', { hasText: USER }).first();
  await row.locator('select[name="role"]').selectOption('sales');
  await row.getByRole('button', { name: 'حفظ' }).click();
  await admin.waitForTimeout(1500);
  await rep.goto(B + '/rep');
  await rep.waitForURL(/\/login/, { timeout: 15000 }).catch(() => {});
  ok(new URL(rep.url()).pathname === '/login', `after the role changed the account signs in again (${new URL(rep.url()).pathname})`);
  ok(await rep.getByTestId('login-role-changed').count() === 1, 'and the sign-in page says why (the role changed)');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
