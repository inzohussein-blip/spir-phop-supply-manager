// «استعادة الافتراضي» in every station's settings: settings only — the data, the company's identity,
// the reps and settings shown by another station stay as they were.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الاستعادة');

  // ── Sales station: changed settings, data and identity ──
  const prefs = await kv(p, 'station.prefs.v1') || {};
  await kvPut(p, 'station.prefs.v1', { ...prefs, collapseGroups: true, qrOn: true, reportFont: 'cairo', credit: false, reps: ['مندوب الاستعادة'], repRates: { 'مندوب الاستعادة': 5 }, dashboard: false });
  const set = await kv(p, 'station.settings.v1') || {};
  await kvPut(p, 'station.settings.v1', { ...set, companyName: 'شركة الاستعادة', phone: '07700000000', headerText: 'سطر مخصص', showDevice: false, primaryColor: '#be123c' });
  await kvPut(p, 'letters.settings.v1', { title: 'عنوان مخصص' });
  await p.evaluate(() => localStorage.setItem('station.theme.v1', 'dark'));
  await p.goto(B + '/station/settings#reset'); await p.waitForSelector('[data-testid="settings-reset"]');
  ok(await p.locator('[data-testid="settings-nav"] [data-section="reset"]').count() === 1, 'the sales station\'s settings end with «استعادة الافتراضي»');
  await Promise.all([p.waitForEvent('load'), p.click('[data-testid="settings-reset-run"]')]);
  await p.waitForSelector('[data-testid="settings-layout"]');
  const P = await kv(p, 'station.prefs.v1'), S = await kv(p, 'station.settings.v1');
  ok(!P.collapseGroups && !P.qrOn && P.reportFont === 'plex' && P.credit === true, 'the board, print and feature options are back to their defaults');
  ok(S.headerText === '' && S.showDevice === true && S.primaryColor !== '#be123c', 'the letterhead\'s look is back to its default');
  ok(S.companyName === 'شركة الاستعادة' && S.phone === '07700000000', 'the company name and contact details stay');
  ok(P.reps[0] === 'مندوب الاستعادة' && P.repRates['مندوب الاستعادة'] === 5, 'the reps and their commission rates stay');
  ok(P.dashboard === false, 'a setting of another station (the general board) is left to that station');
  ok(!(await kv(p, 'letters.settings.v1')) && (await kv(p, 'station.sales.v1')).length === 1, 'the letter texts reset; the invoices are untouched');
  ok(await p.evaluate(() => localStorage.getItem('station.theme.v1')) === null, 'the station\'s look is back to default');

  // ── Accounts: its own settings only ──
  await kvPut(p, 'accounts.prefs.v1', { period: 'year', title: 'كشف مخصص', showProfit: false, showByLab: true, showDetails: true });
  await kvPut(p, 'station.prefs.v1', { ...(await kv(p, 'station.prefs.v1')), collapseGroups: true });
  await p.goto(B + '/accounts/settings#reset'); await p.waitForSelector('[data-testid="settings-reset"]');
  await Promise.all([p.waitForEvent('load'), p.click('[data-testid="settings-reset-run"]')]);
  await p.waitForSelector('[data-testid="settings-layout"]');
  const A = await kv(p, 'station.prefs.v1');
  ok(!(await kv(p, 'accounts.prefs.v1')) && A.dashboard === true && A.collapseGroups === true, 'accounts: its report and board settings reset, the sales station\'s left as they were');

  // ── Sync: every station shared again, this computer's name kept ──
  await p.evaluate(() => localStorage.setItem('lab-sync-exclude', JSON.stringify(['roster.'])));
  await p.goto(B + '/sync/settings#reset'); await p.waitForSelector('[data-testid="settings-reset"]');
  await Promise.all([p.waitForEvent('load'), p.click('[data-testid="settings-reset-run"]')]);
  await p.waitForSelector('[data-testid="settings-layout"]');
  ok(await p.evaluate(() => localStorage.getItem('lab-sync-exclude')) === null, 'sync: every station is shared again');

  // ── Every other station has it too (the rep's window, which needs a signed-in rep: codes.reps) ──
  const missing = [];
  for (const r of ['/store/settings', '/roster/settings', '/reps/settings', '/guide/settings', '/about/settings']) {
    await p.goto(B + r + (r === '/about/settings' ? '' : '#reset'));
    if (!(await p.getByTestId('settings-reset').waitFor({ timeout: 15000 }).then(() => true, () => false))) missing.push(r);
  }
  ok(missing.length === 0, 'every station\'s settings can be put back to default' + (missing.length ? ': missing ' + missing.join(', ') : ''));

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
