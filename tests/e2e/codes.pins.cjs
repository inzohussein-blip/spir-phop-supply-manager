// /license: the codes open with their figures, «المحطات» lists every station, and «رموز الدخول (PIN)»
// sets a station's PINs per code (several for one station, only their hashes kept), which the
// company's device takes at its next check («نسيت الرمز؟ ← تحديث من المزوّد»); hiding the feature
// stops every PIN, showing it brings them back.
const { B, OWNER, ok, launch, done } = require('./lib.cjs');
const HDR = { 'x-forwarded-for': '10.20.30.49' }; // own address: other runs' sign-ins count toward the attempt limit
const TAG = Date.now().toString(36);
const LAB = `شركة الرموز ${TAG}`;
(async () => {
  const b = await launch();
  const errs = [];
  const o = await (await b.newContext({ viewport: { width: 1300, height: 950 }, extraHTTPHeaders: HDR })).newPage();
  o.on('pageerror', (e) => errs.push(`owner ${e.message.slice(0, 120)}`)); o.on('dialog', (d) => d.accept());
  await o.goto(B + '/license'); await o.waitForTimeout(500);
  await o.fill('input[aria-label="كلمة المرور"]', OWNER); await o.click('button:has-text("دخول")');
  await o.waitForSelector('[data-testid="codes-kpis"]', { timeout: 15000 });
  ok(true, 'the codes open with their figures');
  const api = (body) => o.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  const c = await api({ op: 'create', lab: LAB, days: 30 });
  ok(!!c.code, 'a code for the company');

  // «المحطات»
  await o.click('[data-section="stations"]'); await o.waitForSelector('[data-testid="stations-overview"]', { timeout: 15000 });
  const sts = await o.locator('[data-testid="stations-overview"] [data-station]').evaluateAll((els) => els.map((e) => e.getAttribute('data-station')));
  ok(['station', 'accounts', 'letters', 'guide', 'purchasing', 'roster', 'admin', 'sync', 'reps', 'about'].every((x) => sts.includes(x)), `«المحطات» lists every station (${sts.join(', ')})`);
  ok((await o.locator('[data-station="about"]').innerText()).includes('للجميع') && (await o.locator('[data-station="sync"]').innerText()).includes('مع كل رمز'), 'sync comes with every code, «عن التطبيق» is for everyone');

  // The company's device
  const ctxD = await b.newContext({ viewport: { width: 1300, height: 950 }, extraHTTPHeaders: HDR });
  const d = await ctxD.newPage(); d.on('pageerror', (e) => errs.push(`device ${e.message.slice(0, 120)}`));
  await d.goto(B + '/welcome'); await d.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
  await d.fill('input[aria-label="رمز الشركة"]', c.code); await d.click('button:has-text("تفعيل")'); await d.waitForTimeout(1500);
  await d.goto(B + '/roster'); await d.waitForTimeout(1200);
  ok(await d.locator('[data-testid="pin-gate"]').count() === 0, 'no PIN at first');

  // «رموز الدخول (PIN)» for this code: two PINs for the staff station, one for sync
  await o.click('[data-section="codes"]'); await o.reload(); await o.waitForSelector('[data-testid="codes-kpis"]', { timeout: 15000 });
  const card = o.locator(`div[data-lab="${LAB}"]`);
  await card.locator('button[aria-label="رموز الدخول (PIN)"], button[title="رموز الدخول (PIN)"]').first().click();
  await o.waitForSelector('[data-testid="pin-section"]', { timeout: 15000 });
  const pc = o.locator(`[data-testid="pin-code"][data-pin-lab="${LAB}"]`);
  const box = (st) => pc.locator(`[data-testid="pin-station"][data-station="${st}"]`);
  const boxes = await pc.locator('[data-testid="pin-station"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-station')));
  ok(boxes.includes('roster') && boxes.includes('sync') && boxes.includes('reps') && boxes.includes('about') && !boxes.includes('admin'), `a box per station of the code, with sync, reps and about (${boxes.join(', ')})`);
  await box('roster').locator('input[aria-label="اسم الرمز"]').fill('المحاسب');
  await box('roster').locator('input[aria-label="رمز الدخول الجديد"]').fill('2468'); await box('roster').locator('button:has-text("تعيين الرمز")').click(); await o.waitForTimeout(900);
  await box('roster').locator('input[aria-label="اسم الرمز"]').fill('المدير');
  await box('roster').locator('input[aria-label="رمز الدخول الجديد"]').fill('1357'); await box('roster').locator('button:has-text("إضافة رمز آخر")').click(); await o.waitForTimeout(900);
  ok(await box('roster').locator('[data-testid="pin-entry"]').count() === 2 && (await box('roster').innerText()).includes('بانتظار اتصال الجهاز'), 'two PINs for the staff station, waiting for the device');
  ok(!(await box('roster').innerText()).includes('2468'), 'the PINs themselves are never shown');
  await box('roster').locator('input[aria-label="رمز الدخول الجديد"]').fill('1357'); await box('roster').locator('button:has-text("إضافة رمز آخر")').click();
  ok((await box('roster').innerText()).includes('هذا الرمز موجود'), 'the same PIN twice for one station is refused');
  await box('roster').locator('input[aria-label="رمز الدخول الجديد"]').fill('');
  await box('sync').locator('input[aria-label="رمز الدخول الجديد"]').fill('9090'); await box('sync').locator('button:has-text("تعيين الرمز")').click(); await o.waitForTimeout(900);
  const raw = await o.evaluate(async () => (await fetch('/api/license/admin', { cache: 'no-store' })).text());
  ok(!raw.includes('"2468"') && !raw.includes('"9090"'), 'only hashes leave the server');

  // The device takes them at its next check
  const refresh = () => d.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1')); s.checkedAt = 0; localStorage.setItem('local.license.v1', JSON.stringify(s)); });
  await refresh();
  const w = await ctxD.newPage(); w.on('pageerror', (e) => errs.push(`device ${e.message.slice(0, 120)}`));
  await w.goto(B + '/roster'); await w.waitForTimeout(2500); await w.reload();
  await w.waitForSelector('[data-testid="pin-gate"]', { timeout: 15000 });
  await w.fill('input[aria-label="رمز الدخول"]', '1357'); await w.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w.locator('[data-testid="pin-gate"]').count() === 0, 'the second PIN of the station opens it');
  await w.goto(B + '/sync'); await w.waitForSelector('[data-testid="pin-gate"]', { timeout: 15000 });
  await w.fill('input[aria-label="رمز الدخول"]', '2468'); await w.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w.locator('text=رمز غير صحيح').isVisible(), 'each station has its own PIN');
  await w.fill('input[aria-label="رمز الدخول"]', '9090'); await w.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w.locator('[data-testid="pin-gate"]').count() === 0, 'the sync station opens with its own PIN');
  await w.goto(B + '/roster/settings#look'); await w.waitForSelector('[data-testid="pin-card"]', { timeout: 15000 });
  ok(await w.locator('[data-testid="pin-extra"]').count() === 1, 'the station settings say another PIN from the provider is accepted');
  await w.close();
  await o.reload(); await o.waitForSelector('[data-testid="pin-section"]', { timeout: 15000 });
  if (await pc.locator('button[aria-expanded="false"]').count()) await pc.locator('button[aria-expanded="false"]').click();
  ok((await box('roster').innerText()).includes('وصل الجهاز'), 'the owner sees the device got it');

  // Hidden for this company: no PIN; shown again: as before
  await pc.locator('[data-testid="pin-hide-toggle"]').click(); await o.waitForTimeout(900);
  ok(await pc.locator('[data-testid="pin-hidden-badge"]').count() === 1, 'PIN feature hidden for the code');
  await refresh();
  const w2 = await ctxD.newPage();
  await w2.goto(B + '/roster'); await w2.waitForTimeout(2500); await w2.reload(); await w2.waitForTimeout(1500);
  ok(await w2.locator('[data-testid="pin-gate"]').count() === 0, 'hidden: the station opens without a PIN');
  await w2.goto(B + '/roster/settings#look'); await w2.waitForSelector('[data-testid="pin-card-hidden"]', { timeout: 15000 });
  ok(await w2.locator('[data-testid="pin-card"]').count() === 0, 'hidden: a note instead of the PIN card');
  await o.reload(); await pc.waitFor({ timeout: 15000 });
  await pc.locator('[data-testid="pin-hide-toggle"]').click(); await o.waitForTimeout(900);
  await refresh();
  await w2.goto(B + '/roster'); await w2.waitForTimeout(2500); await w2.reload();
  ok(await w2.locator('[data-testid="pin-gate"]').isVisible({ timeout: 10000 }).catch(() => false) || !!(await w2.waitForSelector('[data-testid="pin-gate"]', { timeout: 10000 }).catch(() => null)), 'shown again: the PIN is asked as before');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
