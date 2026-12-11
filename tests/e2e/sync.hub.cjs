// «خادم الشبكة المحلية»: the company runs the app on one of its own computers (LAN_HUB_KEY, no lab
// codes, no internet). Two computers opening it and holding its key sync automatically; a wrong
// key gets nothing.
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
const KEY = process.env.E2E_HUB_KEY || '';
(async () => {
  if (!KEY) { console.log('SKIP sync.hub.cjs — start the server with LAN_HUB_KEY and set E2E_HUB_KEY'); ok(!process.env.CI, 'E2E_HUB_KEY is set in CI'); return done(); }
  const b = await launch();
  const errs = [];
  const computer = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const stamp = Date.now().toString(36);
  const L1 = `مختبر الشبكة 1 ${stamp}`, L2 = `مختبر الشبكة 2 ${stamp}`;
  const x = await computer(), y = await computer(), z = await computer();
  await sellTo(x, L1); await sellTo(y, L2);
  const state = (p) => p.getAttribute('[data-testid="company-sync"]', 'data-state');
  const join = async (p, key) => {
    await p.goto(B + '/sync/auto'); await p.waitForSelector('[data-testid="hub-key"]', { timeout: 20000 });
    await p.fill('input[aria-label="مفتاح الخادم"]', key); await p.click('[data-testid="hub-key"] button');
    await p.waitForTimeout(500);
    await p.check('input[aria-label="المزامنة التلقائية"]');
  };
  const syncNow = async (p) => {
    await p.goto(B + '/sync/auto'); await p.waitForSelector('[data-testid="company-sync-now"]', { timeout: 20000 });
    await p.click('[data-testid="company-sync-now"]');
    for (let i = 0; i < 60 && (await state(p)) !== 'ok'; i++) await p.waitForTimeout(500);
  };
  await join(x, KEY); await join(y, KEY); await join(z, 'wrong-key-123');
  await syncNow(x); await syncNow(y); await syncNow(x);
  const labs = async (p) => ((await kv(p, 'station.labs.v1')) || []).map((l) => l.name);
  ok((await labs(x)).includes(L2) && (await labs(y)).includes(L1), 'two computers with the hub key have each other\'s labs');
  await z.goto(B + '/sync/auto'); await z.waitForTimeout(2500);
  ok((await z.getByTestId('company-sync-state').innerText()).includes('غير صحيح') && !(await labs(z)).includes(L1), 'a wrong key gets nothing');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
