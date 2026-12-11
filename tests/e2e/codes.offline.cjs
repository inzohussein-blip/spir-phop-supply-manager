// A device activated with a lab code keeps working without internet (the license is verified
// offline — its library must be in the saved copy), and makes a sale and its PDF invoice.
const { B, OWNER, ok, launch, done, sellTo, saleLabs } = require('./lib.cjs');
const fs = require('node:fs');
const HDR = { 'x-forwarded-for': '10.20.30.41' };
const LAB = 'مختبر بدون إنترنت ' + Date.now().toString(36); // own address: codes.manager trips the attempt limit
(async () => {
  const b = await launch();
  const errs = [];
  const q = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await q.goto(B + '/license');
  const api = (body) => q.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  const login = await api({ op: 'login', password: OWNER });
  ok(login.ok === true, 'owner signs in (API)');
  const made = await api({ op: 'create', lab: LAB, days: 30 });
  ok(!!made.code, 'code created');

  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, extraHTTPHeaders: HDR, acceptDownloads: true });
  const d = await ctx.newPage(); d.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  await d.goto(B + '/welcome'); await d.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
  await d.fill('input[aria-label="رمز الشركة"]', made.code); await d.click('button:has-text("تفعيل")'); await d.waitForTimeout(1500);
  ok(await d.locator('div[role=dialog]').count() === 0, 'device activated');
  // The device reported its app version; the owner sees it as current.
  const g1 = await q.evaluate(async () => (await fetch('/api/license/admin')).json());
  const row1 = g1.licenses.find((r) => r.lab_name === LAB);
  ok(!!g1.version && row1 && row1.app_version === g1.version, `device version reported (${row1 && row1.app_version} / site ${g1.version})`);
  await q.goto(B + '/license'); await q.waitForSelector('[data-testid="app-version"]', { timeout: 15000 });
  const box = await q.locator(`div[data-lab="${LAB}"] [data-testid="app-version"]`).innerText();
  ok(box.includes('✓') && box.includes(g1.version), `code manager shows the device version as current (${box.replace(/\n/g, ' ')})`);
  await d.goto(B + '/welcome'); await d.waitForTimeout(800);
  ok((await d.locator('[data-testid="app-version"]').innerText()).includes(g1.version), 'welcome page shows the version');
  // After an app update the device reports at once (not after the usual 6 hours).
  await d.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1')); s.version = 'old-version'; s.checkedAt = Date.now(); localStorage.setItem('local.license.v1', JSON.stringify(s)); });
  await d.goto(B + '/station'); await d.waitForTimeout(2500);
  ok(await d.evaluate(() => JSON.parse(localStorage.getItem('local.license.v1')).version) === g1.version, 'a new app version is reported at the next open');
  // The codes service failing (errors, error pages) never locks a working device.
  for (const [label, fulfill] of [
    ['500 page', { status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' }],
    ['503 JSON', { status: 503, contentType: 'application/json', body: '{"error":"unavailable"}' }],
    ['500 JSON', { status: 500, contentType: 'application/json', body: '{"ok":false,"error":"stopped"}' }],
    ['404 page', { status: 404, contentType: 'text/html', body: 'not found' }],
  ]) {
    let hits = 0;
    await ctx.route('**/api/{license**,daily}', (route) => { hits++; route.fulfill(fulfill); });
    await d.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1')); s.checkedAt = 0; localStorage.setItem('local.license.v1', JSON.stringify(s)); localStorage.removeItem('local.license.enabledAt'); });
    await d.goto(B + '/station'); await d.waitForTimeout(2000);
    ok(await d.locator('div[role=dialog]').count() === 0 && await d.evaluate(() => !JSON.parse(localStorage.getItem('local.license.v1')).blocked && localStorage.getItem('local.license.enabled') === '1'),
      `codes service ${label}: device stays open (${hits} failed calls)`);
    ok(hits >= 1, `codes service ${label}: the device did ask (and got the failure)`);
    await ctx.unroute('**/api/{license**,daily}');
  }
  let saved = null;
  for (let i = 0; i < 180 && !saved; i++) {
    await d.waitForTimeout(1000);
    saved = await d.evaluate(async () => { const m = await (await caches.open('local-meta')).match('/__local-meta'); return m ? (await m.json()).build : null; });
  }
  ok(!!saved, 'offline copy saved');

  await ctx.setOffline(true);
  await d.goto(B + '/station'); await d.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 }); await d.waitForTimeout(1500);
  ok(await d.locator('div[role=dialog]').count() === 0, 'offline: station open (license verified without internet)');
  ok(await d.locator('text=يعمل بالتفعيل السابق').count() === 0, 'offline: no «previous activation» notice');
  await sellTo(d, 'مختبر الرمز بدون إنترنت');
  ok((await saleLabs(d)).includes('مختبر الرمز بدون إنترنت'), 'offline: a sale saved on the activated device');
  const [dl] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(fs.readFileSync(await dl.path()).subarray(0, 5).toString('latin1') === '%PDF-', 'offline: the invoice as PDF');
  // No contact with the site for 20 days (no daily check got through): it keeps working as normal
  // until the code's own end date — the daily check only renews what the device knows.
  await d.evaluate(() => {
    const ago = Date.now() - 20 * 86400_000;
    const s = JSON.parse(localStorage.getItem('local.license.v1'));
    localStorage.setItem('local.license.v1', JSON.stringify({ ...s, checkedAt: ago, contactAt: ago }));
    localStorage.setItem('local.daily.at', String(ago));
  });
  await d.goto(B + '/station'); await d.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 }); await d.waitForTimeout(1500);
  ok(await d.locator('div[role=dialog]').count() === 0, 'offline 20 days without any check: the station still works (until the end date)');
  await ctx.setOffline(false);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
