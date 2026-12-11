// The new green look's own pages (accounts station): «لوحة التحكم», «التحليلات», «لوحة المهام»
// (quotes and fault tickets moved between stages), the top bar's pill tabs and ⌘K over the records,
// the reps' phone card — and none of it in the classic look.
const { B, ok, launch, done, resetLocal, sellTo, kv, kvPut, ymdBaghdad } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('استبدال الحساس') : d.accept()));
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy', 'supply-ui': 'new' });
  const LAB = 'مختبر اللوحة';
  await sellTo(p, LAB);

  // A quote and a fault ticket, straight into this device's data.
  const today = ymdBaghdad();
  await kvPut(p, 'station.quotes.v1', [{ id: 'q-ui-1', quote_no: 7, quote_ref: 'Q-7', date: today, valid_until: ymdBaghdad(5), lab_id: null, lab_name: LAB, lab_phone: null, rep: null, notes: null,
    lines: [{ item_id: 'x', name: 'Test Kit', device_name: 'Test Device', qty: 2, unit_price: 100000, discount_pct: 0, is_free: false, line_gross: 200000, line_discount: 0, line_total: 200000, unit_cost: 60000 }],
    gross_total: 200000, discount_total: 0, free_value: 0, net_total: 200000, status: 'open', created_at: Date.now() }]);
  await kvPut(p, 'station.units.v1', [{ id: 'u-ui-1', lab_id: 'l1', lab_name: LAB, model: 'Mindray BS-240', serial: 'S1', installed_on: '2026-01-01', service_months: 0, active: true, created_at: Date.now() }]);
  await kvPut(p, 'station.tickets.v1', [{ id: 't-ui-1', ticket_no: 3, ticket_ref: 'T-3', unit_id: 'u-ui-1', lab_id: 'l1', lab_name: LAB, opened: today, problem: 'لا يقرأ', urgent: true, status: 'open', created_at: Date.now() }]);

  // ── «لوحة التحكم» ──
  await p.goto(B + '/accounts/dashboard'); await p.waitForSelector('[data-testid="control-page"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/accounts/dashboard"]').count() === 1 && await p.locator('aside a[href="/accounts/tasks"]').count() === 1, 'new look: the dashboard, analytics and tasks in the accounts menu');
  ok((await p.getByTestId('control-kpi-net').innerText()).includes('100,000'), 'dashboard: the month\'s net sales (the sale just made)');
  ok((await p.getByTestId('control-kpi-open').innerText()).includes('1'), 'dashboard: the open quote is counted');
  ok(await p.locator('[data-testid="control-week"] .rounded-full').count() >= 7, 'dashboard: the week\'s pill bars');
  ok(await p.getByTestId('control-collected').count() === 1 && await p.getByTestId('control-today').count() === 1 && await p.getByTestId('control-reps').count() === 1, 'dashboard: collection gauge, today, the reps');
  ok(await p.getByTestId('ui-tabs').isVisible() && (await p.getByTestId('ui-tabs').locator('a[aria-current="page"]').innerText()).includes('لوحة التحكم'), 'top bar: the station\'s pages as pills, this one highlighted');
  ok(await p.getByTestId('side-mandoob').isVisible(), 'side menu: the reps\' phone window card');

  // ── «التحليلات» ──
  await p.goto(B + '/accounts/analytics'); await p.waitForSelector('[data-testid="analytics-page"]', { timeout: 20000 });
  ok((await p.getByTestId('analytics-kpi-net').innerText()).includes('100,000'), 'analytics: net sales of the period');
  ok(await p.locator('[data-testid="analytics-trend"] svg path').count() >= 2 && (await p.getByTestId('analytics-devices').innerText()).includes('Test Device'), 'analytics: the daily trend and sales by device');
  ok(await p.locator('[data-testid="heatmap"] span').count() >= 7 * 19, 'analytics: the last 20 weeks of activity');
  await p.click('[data-testid="range-7"]');
  ok((await p.getByTestId('analytics-kpi-net').innerText()).includes('7'), 'analytics: 7 days');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="analytics-excel"]')]);
  ok(dl.suggestedFilename().endsWith('.xlsx'), 'analytics: Excel');

  // ── «لوحة المهام» ──
  await p.goto(B + '/accounts/tasks'); await p.waitForSelector('[data-testid="kanban"]', { timeout: 20000 });
  ok(await p.locator('[data-testid="col-new"] [data-card="Q-7"]').count() === 1, 'tasks: the quote in «جديد»');
  await p.selectOption('select[aria-label="نقل Q-7"]', 'sent');
  await p.locator('[data-testid="col-sent"] [data-card="Q-7"]').waitFor({ timeout: 5000 });
  ok(((await kv(p, 'station.board.v1')) || {})['q:q-ui-1'] === 'sent', 'tasks: moved to «مُرسل» (kept with the station data)');
  await p.locator('[data-card="Q-7"]').dragTo(p.getByTestId('col-accepted'));
  await p.locator('[data-testid="col-accepted"] [data-card="Q-7"]').waitFor({ timeout: 5000 }).catch(() => {});
  ok(await p.locator('[data-testid="col-accepted"] [data-card="Q-7"]').count() === 1, 'tasks: dragged to «مقبول»');
  await p.click('[data-testid="board-tickets"]');
  ok(await p.locator('[data-testid="col-open"] [data-card="T-3"]').count() === 1, 'tasks: the fault ticket in «مفتوح»');
  await p.selectOption('select[aria-label="نقل T-3"]', 'done');
  await p.locator('[data-testid="col-done"] [data-card="T-3"]').waitFor({ timeout: 5000 });
  const t = ((await kv(p, 'station.tickets.v1')) || [])[0];
  ok(t?.status === 'done' && t?.fix === 'استبدال الحساس', 'tasks: «مُغلق» closes the ticket with what was done');

  // ── ⌘K over the records ──
  await p.keyboard.press('Control+k'); await p.waitForSelector('[data-testid="ui-palette"]');
  await p.keyboard.type(LAB);
  await p.locator('[data-testid="ui-palette"] button', { hasText: 'كشف حساب المختبر' }).first().click();
  await p.waitForURL(/\/station\/statement\//, { timeout: 20000 });
  ok(true, '⌘K: a lab found by name opens its statement');

  // ── The classic look: none of it (not under UI=new, which puts the new look back on every page) ──
  if (process.env.UI !== 'new') {
  await p.evaluate(() => localStorage.removeItem('supply-ui'));
  await p.goto(B + '/accounts'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  ok(await p.locator('aside a[href="/accounts/dashboard"]').count() === 0 && await p.locator('aside a[href="/accounts/tasks"]').count() === 0, 'classic: no new pages in the menu');
  ok(await p.getByTestId('ui-tabs').count() === 0 && await p.getByTestId('side-mandoob').count() === 0 && await p.getByTestId('ui-topbar').count() === 0, 'classic: no tabs, no phone card, no top bar');
  await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="welcome-footer"]');
  ok(!(await p.locator('a[href="/accounts/dashboard"]').isVisible()), 'classic: no dashboard card on the welcome page');
  }

  ok(errs.length === 0, `no page errors${errs.length ? `: ${errs.join(' | ')}` : ''}`);
  await b.close();
  done();
})();
