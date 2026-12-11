// Every station manages itself from its own «الإعدادات»: the accounts report (the period it opens
// with, its title, a version without profit), the statistics (period, labs that stopped buying),
// and the sync station (which stations this computer shares).
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const LAB = 'مختبر الإعدادات';
  await sellTo(p, LAB);

  // ── Every station: a side menu leading to its settings, in the shared settings frame ──
  for (const [path, href] of [['/station', '/station/settings'], ['/accounts', '/accounts/settings'], ['/guide', '/guide/settings'], ['/store', '/store/settings'], ['/roster', '/roster/settings'], ['/reps', '/reps/settings'], ['/sync', '/sync/settings']]) {
    await p.goto(B + path); await p.waitForTimeout(900);
    ok(await p.locator(`aside a[href="${href}"]`).count() >= 1, `${path}: a side menu with its settings`);
    await p.goto(B + href); await p.waitForSelector('[data-testid="settings-layout"]', { timeout: 20000 });
    const secs = await p.locator('[data-testid="settings-nav"] [data-section]').count();
    ok(secs >= 2 && await p.locator('[data-testid="settings-nav"] [data-section="look"]').count() === 1, `${href}: sections, with «الأمان والمظهر» (${secs})`);
  }

  // ── Accounts: opens on all periods, its own title, no profit ──
  await p.goto(B + '/accounts/settings#report'); await p.waitForSelector('[data-testid="accounts-prefs"]', { timeout: 20000 });
  await p.selectOption('select[aria-label="الفترة الافتراضية"]', 'all');
  await p.fill('input[aria-label="عنوان التقرير"]', 'كشف مبيعات الفرع');
  await p.uncheck('input[aria-label^="الكلفة وصافي الأرباح"]');
  await p.click('[data-testid="accounts-prefs-save"]'); await p.waitForTimeout(400);
  await p.goto(B + '/accounts/report'); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  const rep = await p.locator('#doc-sheet').innerText();
  ok(rep.includes('كشف مبيعات الفرع') && rep.includes('البداية'), 'accounts: its own title, opening on all periods');
  ok(!rep.includes('صافي الأرباح') && !rep.includes('الكلفة'), 'accounts: a version without cost and profit');

  // ── Statistics: opens on this year; a lab whose last purchase is 100 days old is «منقطع» after 30 ──
  const sales = await kv(p, 'station.sales.v1');
  const old = new Date(Date.now() - 100 * 86400000).toISOString().slice(0, 10);
  await kvPut(p, 'station.sales.v1', sales.map((s) => ({ ...s, sale_date: old })));
  await p.goto(B + '/accounts/settings?s=' + Date.now() + '#stats'); await p.waitForSelector('[data-testid="stats-prefs"]', { timeout: 20000 });
  await p.selectOption('select[aria-label="فترة الإحصائيات"]', 'all');
  await p.fill('input[aria-label="أيام الانقطاع"]', '30');
  await p.click('[data-testid="stats-prefs-save"]'); await p.waitForTimeout(400);
  const sp = await kv(p, 'stats.prefs.v1');
  ok(sp.period === 'all' && sp.lapseDays === 30, 'statistics: settings saved');
  await p.goto(B + '/accounts/labs'); await p.waitForTimeout(1500);
  ok(await p.locator('tr', { hasText: LAB }).getByTestId('lab-lapsed').count() === 1, 'statistics: the lab that stopped buying is marked «منقطع»');
  ok((await p.locator('button:has-text("كل الفترات")').getAttribute('class')).includes('bg-brand'), 'statistics: opens on the chosen period');

  // ── Sync: letters kept to this computer stay out of its sync file ──
  await p.goto(B + '/station/letters/new'); await p.waitForSelector('[data-testid="letter-form"]', { timeout: 20000 });
  await p.fill('[data-testid="letter-form"] input[name=recipient]', 'مذخر الإعدادات'); await p.fill('[data-testid="letter-form"] input[name=authorized_name]', 'مخوّل');
  await p.click('[data-testid="letter-form"] button:has-text("حفظ")'); await p.waitForURL(/\/letters\/view\//);
  await p.goto(B + '/sync/settings#shared'); await p.waitForSelector('[data-testid="sync-stations"]', { timeout: 20000 });
  await p.uncheck('input[aria-label="مشاركة كتب التخويل"]');
  await p.goto(B + '/sync/file'); await p.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم الحاسوب"]', 'حاسوب الإعدادات'); await p.locator('input[aria-label="اسم الحاسوب"]').blur();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="sync-export"]')]);
  const file = JSON.parse(require('node:fs').readFileSync(await dl.path(), 'utf8'));
  const colls = Object.keys(file.colls);
  ok(colls.some((k) => k.startsWith('station.')) && !colls.some((k) => k.startsWith('letters.')) && file.device.name === 'حاسوب الإعدادات', 'sync: letters kept to this computer are not in its sync file; the name is');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
