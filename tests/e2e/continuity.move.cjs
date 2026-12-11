// «النقل إلى نسخة أخرى»: this device's data handed to another address of the app (here the same
// server on 127.0.0.1 — another origin, so an empty browser store) in one click, brought in only
// after the user confirms there; and «حالة الخدمة» says what works when the provider's site is down.
const { B, ok, launch, done, resetLocal, sellTo, kv } = require('./lib.cjs');
const OTHER = B.replace('localhost', '127.0.0.1');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; ctx.on('page', (pg) => pg.on('pageerror', (e) => errs.push(`${pg.url()} ${e.message.slice(0, 140)}`)));
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const LAB = 'مختبر النقل ' + Date.now().toString(36);
  await sellTo(p, LAB);

  await p.goto(B + '/sync/move'); await p.waitForSelector('[data-testid="move-page"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/sync/move"]').count() >= 1, 'sync station menu: «النقل إلى نسخة أخرى»');
  await p.fill('[data-testid="move-target"]', B);
  ok(await p.getByTestId('move-start').isDisabled(), 'this same address is refused as a target');
  await p.fill('[data-testid="move-target"]', OTHER);
  const [w] = await Promise.all([ctx.waitForEvent('page'), p.click('[data-testid="move-start"]')]);
  await w.waitForSelector('[data-testid="move-arrived"]', { timeout: 30000 });
  const arrived = await w.getByTestId('move-arrived').innerText();
  ok(arrived.includes(B.replace(/^https?:\/\//, '')), `the other copy shows where the data came from (${arrived.slice(0, 80)})`);
  ok(((await kv(w, 'station.sales.v1')) || []).length === 0, 'nothing is brought in before the user confirms');
  await w.click('[data-testid="move-accept"]');
  await w.waitForSelector('[data-testid="move-received"]', { timeout: 20000 });
  ok(((await kv(w, 'station.sales.v1')) || []).some((s) => s.lab_name === LAB), 'confirmed: the sale is in the other copy');
  await p.waitForFunction(() => document.querySelector('[data-testid="move-step"]')?.textContent?.includes('تم النقل'), null, { timeout: 10000 });
  ok(true, 'the sending page says the move is done');
  ok(((await kv(p, 'station.sales.v1')) || []).some((s) => s.lab_name === LAB), 'the data stays on this device too');
  await w.goto(OTHER + '/station/sales'); 
  ok(await w.waitForSelector(`td:has-text("${LAB}")`, { timeout: 20000 }).then(() => true, () => false), 'the other copy\'s sales page lists it');
  await w.close();

  // ── «حالة الخدمة» ──
  await p.goto(B + '/about/status'); await p.waitForSelector('[data-testid="service-status"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/about/status"]').count() >= 1, '«عن التطبيق» menu: «حالة الخدمة»');
  await p.waitForFunction(() => document.querySelector('[data-testid="status-server"]')?.textContent?.includes('متصل'), null, { timeout: 15000 });
  ok(true, 'status: the provider\'s site is up');
  ok((await p.getByTestId('status-license').innerText()).includes('لا يحتاج'), 'status: no code needed here (codes off)');
  ok(await p.getByTestId('status-table').count() === 1 && await p.locator('[data-testid="status-move"] a[href="/sync/move"]').count() === 1, 'status: what needs the site, the alternatives, and the move');
  await ctx.route('**/api/license**', (r) => r.abort());
  await p.click('button:has-text("تحقق الآن")');
  await p.waitForFunction(() => document.querySelector('[data-testid="status-server"]')?.textContent?.includes('لا يردّ'), null, { timeout: 15000 });
  ok((await p.getByTestId('status-server').innerText()).includes('المحطات تعمل كالمعتاد'), 'status: the site down — «the stations work as usual»');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
