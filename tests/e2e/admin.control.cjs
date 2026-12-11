// The admin panel's controls (after spir-lab-manager): a user's limits (most discount, returns), an
// invoice past them sent to the admin as a request, approved (it runs in the user's name) or
// rejected, a cancellation asked for, the bell in the top bar, and the invoice's QR code opening
// the public «التحقق من مستند» page (a forged link shows nothing).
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
  ok(await admin.locator('aside a[href="/approvals"]').count() === 1 && await admin.getByTestId('bell').count() === 1, 'side menu: «الموافقات», and the bell in the top bar');

  const stamp = Date.now().toString(36);
  const LAB = `مختبر الموافقات ${stamp}`, ITEM = `Approve Kit ${stamp}`, USER = `sl${stamp}`;
  await admin.goto(B + '/labs'); await admin.click('button:has-text("إضافة مختبر")');
  const d = admin.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB);
  await d.getByRole('button', { name: 'حفظ' }).click();
  await admin.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await admin.goto(B + '/inventory');
  const f = admin.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('20');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await admin.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });

  // ── A «مبيعات» user, at most 10% discount ──
  await admin.goto(B + '/users');
  await admin.fill('input[name="full_name"]', `بائع ${stamp}`); await admin.fill('input[name="username"]', USER); await admin.fill('input[name="password"]', 'sl-pass-1');
  await admin.selectOption('select[name="role"]', 'sales');
  await admin.getByRole('button', { name: 'إضافة' }).click();
  const lim = admin.locator(`[data-testid="user-limits"][data-user="${USER}"]`);
  await lim.waitFor({ timeout: 15000 });
  await lim.locator('input[aria-label="أقصى خصم"]').fill('10');
  await lim.getByRole('button', { name: 'حفظ' }).click(); await admin.waitForTimeout(1200);
  await admin.reload();
  ok((await admin.locator(`[data-testid="user-limits"][data-user="${USER}"] input[aria-label="أقصى خصم"]`).inputValue()) === '10', 'the user\'s most discount is kept (10%)');

  const sp = settled(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
  sp.on('pageerror', (e) => errs.push(`${sp.url()} ${e.message.slice(0, 140)}`));
  sp.on('dialog', (dl) => dl.accept('أُدخلت بالخطأ'));
  await login(sp, USER, 'sl-pass-1');
  // A page outside the role (admin only) is turned back before it renders, typed or fetched by the app.
  await sp.goto(B + '/users');
  const rsc = await sp.evaluate(async () => { const r = await fetch('/audit', { headers: { RSC: '1' } }); return new URL(r.url).pathname; });
  ok(new URL(sp.url()).pathname === '/' && rsc === '/', `a «مبيعات» account is turned back from admin pages (${new URL(sp.url()).pathname}, ${rsc})`);
  const sell = async (pct) => {
    await sp.goto(B + '/pos'); await sp.getByRole('button', { name: new RegExp(LAB) }).click();
    await sp.fill('[data-testid="pos-item-search"]', ITEM);
    await sp.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).click();
    await sp.locator(`[data-testid="pos-line"][data-name="${ITEM}"] input[aria-label="الخصم"]`).fill(String(pct));
    await sp.click('[data-testid="pos-save"]');
  };

  // ── 20% is past the limit: a request, no invoice ──
  await sell(20);
  await sp.waitForFunction(() => /موافقة المدير/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok(new URL(sp.url()).pathname === '/pos' && /موافقة المدير/.test(await sp.locator('body').innerText()), 'a 20% discount is not saved: «تحتاج موافقة المدير»');
  await admin.goto(B + '/');
  await admin.waitForSelector('[data-testid="bell-count"]', { timeout: 15000 }).catch(() => {});
  await admin.click('[data-testid="bell"]');
  ok(await admin.locator('[data-testid="bell-panel"] [data-notice="approvals"]').count() === 1, 'the admin\'s bell shows the request waiting');
  await admin.goto(B + '/approvals');
  const req = admin.locator('[data-testid="approvals-list"] tr[data-kind="sale"]', { hasText: LAB }).first();
  ok((await req.innerText()).includes('20.0%'), 'the request says why (a 20% discount, the limit 10%)');
  await req.getByTestId('approve').click();
  await admin.waitForURL(/s=|approvals/); await admin.goto(B + '/approvals?s=approved');
  const done1 = admin.locator('[data-testid="approvals-list"] tr[data-kind="sale"]', { hasText: LAB }).first();
  await done1.waitFor({ timeout: 15000 });
  ok((await done1.getByTestId('approval-status').innerText()).includes('تمت الموافقة'), 'approved: the invoice is saved');
  await done1.getByRole('link', { name: 'الفاتورة' }).click(); await admin.waitForURL(/\/sales\/[0-9a-f-]{36}$/);
  ok((await admin.locator('#doc-sheet').first().innerText()).includes('80,000'), 'the approved invoice: 100,000 − 20% = 80,000');

  // ── 5% is within the limit; its QR code opens the public check ──
  await sell(5);
  await sp.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const qr = await sp.getByTestId('doc-qr').first().getAttribute('data-qr');
  ok(/\/verify\/[\w-]+\.[\w-]+$/.test(qr || ''), 'within the limit it saves, and the invoice carries a QR link to /verify');
  const pub = await (await b.newContext()).newPage();
  await pub.goto(qr);
  ok((await pub.getByTestId('verify-state').getAttribute('data-state')) === 'ok' && /فاتورة رقم \d+/.test(await pub.getByTestId('verify-title').innerText()), 'a phone with no sign-in: «فاتورة صحيحة وسارية»');
  await pub.goto(qr.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')));
  ok((await pub.getByTestId('verify-state').getAttribute('data-state')) === 'none', 'a changed link: «مستند غير معروف»');

  // ── A cancellation asked for, approved: the check says «ملغاة» ──
  await sp.click('[data-testid="request-cancel"]');
  await sp.waitForFunction(() => /طلب الإلغاء/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await admin.goto(B + '/approvals');
  await admin.locator('[data-testid="approvals-list"] tr[data-kind="cancel"]', { hasText: LAB }).first().getByTestId('approve').click();
  await admin.waitForTimeout(2000);
  await pub.goto(qr);
  ok((await pub.getByTestId('verify-state').getAttribute('data-state')) === 'bad' && (await pub.getByTestId('verify-state').innerText()).includes('ملغاة'), 'cancelled on approval: the check shows «فاتورة ملغاة»');

  // ── Another request rejected; the user sees how theirs went ──
  await sell(30);
  await sp.waitForFunction(() => /موافقة المدير/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  await admin.goto(B + '/approvals');
  await admin.locator('[data-testid="approvals-list"] tr[data-kind="sale"]', { hasText: LAB }).first().getByTestId('reject').click();
  await admin.waitForTimeout(1500);
  await sp.goto(B + '/approvals?s=');
  const mine = await sp.locator('[data-testid="approvals-list"] tbody tr').allInnerTexts();
  ok(mine.some((t) => t.includes('مرفوض')) && mine.some((t) => t.includes('تمت الموافقة')) && await sp.getByTestId('approve').count() === 0, 'the user sees their requests (approved, rejected) and cannot decide');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
