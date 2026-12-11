const { B, ok, launch, done, kv, resetLocal, sellTo, saleLabs } = require('./lib.cjs');
// Station data in IndexedDB: moving an older install, two open tabs, the space meter.
(async () => {
  const b = await launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  // An install from before the move: its data is in localStorage.
  await p.goto(B + '/welcome');
  await resetLocal(p, {
    'local.activation.v1': 'legacy',
    'station.settings.v1': JSON.stringify({ companyName: 'شركة الترحيل' }),
    'station.theme.v1': 'dark',
  });
  await p.goto(B + '/station/settings#data'); await p.waitForSelector('[data-testid="storage-usage"]', { timeout: 15000 });
  ok(await p.locator('[data-testid="set-company"]').inputValue() === 'شركة الترحيل', 'older data shows after the move');
  const left = await p.evaluate(() => ({ s: localStorage.getItem('station.settings.v1'), t: localStorage.getItem('station.theme.v1') }));
  ok(left.s === null, 'moved data is removed from localStorage');
  ok(left.t === 'dark', 'the theme choice stays in localStorage (applied before paint)');
  ok((await kv(p, 'station.settings.v1'))?.companyName === 'شركة الترحيل', 'data is in IndexedDB');
  const meter = await p.locator('[data-testid="storage-usage"]').innerText();
  ok(meter.includes('المساحة المستخدمة') && !meter.includes('المخزن الصغير'), 'space meter shows the large store');
  await p.reload(); await p.waitForSelector('[data-testid="storage-usage"]');
  ok(await p.locator('[data-testid="set-company"]').inputValue() === 'شركة الترحيل', 'data still there after reload');

  // Two tabs open on the station: a sale saved in each keeps both.
  const tab = async () => {
    const t = await ctx.newPage(); t.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); t.on('dialog', (d) => d.accept());
    await t.goto(B + '/station'); await t.waitForSelector('[data-testid="board-lab"]', { timeout: 15000 });
    return t;
  };
  const t1 = await tab(), t2 = await tab();
  await sellTo(t1, 'مختبر التبويب الأول');
  await sellTo(t2, 'مختبر التبويب الثاني');
  const names = await saleLabs(t1);
  ok(names.length === 2, `two tabs: both sales kept (${names.length})`);
  const t3 = await tab();
  await t3.goto(B + '/station/sales'); await t3.waitForTimeout(1200);
  const body = await t3.locator('body').innerText();
  ok(body.includes('مختبر التبويب الأول') && body.includes('مختبر التبويب الثاني'), 'a new tab lists both sales');

  // An older saved copy of the app, opened offline, writes to localStorage again: its sales are
  // added, everything else it wrote never replaces the current data.
  await t3.evaluate(() => {
    localStorage.setItem('station.sales.v1', JSON.stringify([{ id: 'from-old-copy', sale_no: 999, sale_date: '2026-01-01', lab_id: 'x', lab_name: 'مختبر النسخة القديمة', gross_total: 0, discount_total: 0, free_value: 0, net_total: 0, cost_total: 0, status: 'done', notes: null, lines: [], created_at: Date.now() }]));
    localStorage.setItem('station.settings.v1', JSON.stringify({ companyName: 'إعدادات النسخة القديمة' }));
  });
  await t3.reload(); await t3.waitForTimeout(1200);
  const vs = await saleLabs(t3);
  ok(vs.length === 3 && vs.includes('مختبر النسخة القديمة') && vs.includes('مختبر التبويب الأول'), `old-copy sale added, none lost (${vs.length})`);
  ok((await kv(t3, 'station.settings.v1')).companyName === 'شركة الترحيل', 'old-copy settings do not replace the current ones');
  ok(await t3.evaluate(() => localStorage.getItem('station.sales.v1') === null && localStorage.getItem('station.settings.v1') === null), 'localStorage cleared again');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
