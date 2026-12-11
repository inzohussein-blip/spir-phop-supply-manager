// Every public page opens without errors or sideways scrolling — desktop, phone and dark mode.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
const routes = ['/welcome', '/station', '/station/sales', '/station/labs', '/station/trash', '/station/items', '/store/inventory', '/station/devices', '/station/settings', '/station/invoice/FIRST', '/station/page/PAGE', '/station/quotes', '/station/debts', '/station/returns', '/station/pricing', '/store/stocktake', '/store/reorder', '/guide/service', '/accounts/forecast', '/station/statement/LAB', '/accounts/analysis',
  '/accounts', '/accounts/reports', '/accounts/report', '/accounts/stats', '/accounts/labs', '/accounts/settings', '/orders', '/orders/new', '/orders/buy', '/orders/delivery', '/orders/platforms', '/orders/calculator', '/orders/shop', '/orders/report', '/orders/settings', '/shop', '/about/orders',
  '/store', '/store/lots', '/store/report', '/store/settings', '/store/suppliers',
  '/roster', '/roster/attendance', '/roster/leaves', '/roster/payroll', '/roster/schedule', '/roster/settings', '/roster/staff', '/sync', '/sync/file', '/sync/auto', '/sync/log', '/sync/settings', '/about', '/about/station', '/about/reps', '/about/faq', '/about/settings', '/reps', '/reps/order', '/reps/list', '/reps/commissions', '/reps/settings', '/mandoob', '/license',
  '/guide', '/guide/edit', '/guide/manual', '/guide/media', '/guide/settings', '/guide/device/g-xn350'];
(async () => {
  const b = await launch();
  for (const [w, h, theme] of [[1440, 900, 'light'], [390, 844, 'light'], [1440, 900, 'dark']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message.slice(0, 150)));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text().slice(0, 150)); });
    await p.goto(B + '/welcome');
    await resetLocal(p, { theme, 'local.activation.v1': 'legacy' });
    // Some data, so the lists, charts and the invoice page have something to draw.
    await sellTo(p, 'زبون الفحص الشامل', { free: 1 });
    const first = ((await kv(p, 'station.sales.v1')) || [{ id: 'x' }])[0].id;
    // A custom side-menu page («واجهات مخصّصة»).
    await kvPut(p, 'station.pages.v1', [{ id: 'crawlpage', title: 'واجهة الفحص', content: 'نص' }]);
    let bad = 0;
    for (const r0 of routes) {
      const r = r0.replace('FIRST', first).replace('PAGE', 'crawlpage').replace('LAB', ((await kv(p, 'station.labs.v1')) || [{ id: 'x' }])[0].id);
      errs.length = 0;
      let status = 0;
      try { status = (await p.goto(B + r, { waitUntil: 'networkidle' })).status(); } catch (e) { errs.push('NAV ' + e.message.slice(0, 100)); }
      await p.waitForTimeout(250);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (errs.length || ov > 2 || status >= 400) { bad++; console.log(`  [${w} ${theme}] ${r} status=${status} overflowX=${ov} ${errs.join(' || ')}`); }
    }
    ok(bad === 0, `${routes.length} pages at ${w}px ${theme}: no errors, no sideways scroll`);
    await ctx.close();
  }
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
