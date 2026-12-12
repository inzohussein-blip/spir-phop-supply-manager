// The other supply stations on the same device: Settings shaping the documents (company name,
// hidden columns, logo), the accounts report (totals, lab filter) and the statistics (sections,
// active labs).
const { B, ok, launch, done, kv, resetLocal, sellTo, boardSale } = require('./lib.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // Two sales to two labs (one with a free kit).
  await sellTo(p, 'زبون أ', { free: 1 });
  await sellTo(p, 'زبون ب');

  // ── Settings: the company and the letterhead (lab-station style: saved on leaving a field, no tabs) ──
  await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="set-company"]', { timeout: 20000 });
  ok(await p.locator('[data-testid="settings-nav"] [data-section="letterhead"]').count() === 1 && await p.locator('button:has-text("الهوية والشعار")').count() === 0, 'the letterhead has its own sections in the side column (no tabs on top)');
  await p.fill('[data-testid="set-company"]', 'شركة الاختبار للتجهيز'); await p.locator('[data-testid="set-company"]').blur();
  ok(await p.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid="settings-saved"]')).opacity === '1', null, { timeout: 3000 }).then(() => true, () => false), '«حُفظ» shows when a field is left');
  await p.click('[data-testid="settings-nav"] [data-section="letterhead"]');
  await p.uncheck('[data-testid="set-show-device"]');
  await p.waitForTimeout(400);
  const s = await kv(p, 'station.settings.v1');
  ok(s.companyName === 'شركة الاختبار للتجهيز' && s.showDevice === false, 'settings saved on the device at once');
  // A logo (made small in the browser, kept on the device).
  const png = path.join(os.tmpdir(), 'ssm-logo.png');
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAHElEQVQYV2NkYGD4z8DAwMgABXAGNgGwSgwVAFbmAgXQdISfAAAAAElFTkSuQmCC', 'base64'));
  await p.click('[data-testid="settings-nav"] [data-section="report"]');
  await p.setInputFiles('input[type=file][aria-label="شعار الشركة"]', png); await p.waitForTimeout(800);
  ok(/^data:image\//.test((await kv(p, 'station.settings.v1')).logo || ''), 'logo saved on the device');
  // The logo at the top of the side menu, and the small triangle that folds the menu away.
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  ok(await p.locator('aside [data-testid="side-logo"]').isVisible(), 'the company logo sits at the top of the side menu');
  await p.click('[data-testid="side-collapse"]');
  ok(!(await p.locator('aside').first().isVisible()) && await p.getByTestId('side-reopen').isVisible(), 'the triangle folds the side menu away');
  await p.click('[data-testid="side-reopen"]');
  ok(await p.locator('aside').first().isVisible(), 'and brings it back');

  // The invoice follows the settings.
  await p.goto(B + '/station/sales'); await p.locator('tr', { hasText: '1001' }).getByRole('link', { name: /PDF/ }).click(); await p.waitForURL(/\/station\/invoice\//);
  const inv = p.locator('#doc-sheet');
  ok((await inv.innerText()).includes('شركة الاختبار للتجهيز'), 'invoice carries the company name');
  ok(!(await inv.locator('th', { hasText: 'القسم' }).count()), 'the hidden «device» column is gone');
  ok(await inv.locator('header img').count() === 1, 'the logo is on the letterhead');

  // ── Accounts and statistics: the report ──
  await p.goto(B + '/accounts/report'); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  let rep = await p.locator('#doc-sheet').innerText();
  ok(rep.includes('زبون أ') && rep.includes('زبون ب') && rep.includes('200,000'), 'accounts: both labs and the total sold (200,000)');
  ok(rep.includes('صافي الأرباح') && rep.includes('20,000'), 'accounts: net profit = 200,000 − 3 × 60,000');
  const labB = (await kv(p, 'station.labs.v1')).find((l) => l.name === 'زبون ب').id;
  await p.selectOption('[data-testid="accounts-lab"]', labB); await p.waitForTimeout(400);
  rep = await p.locator('#doc-sheet').innerText();
  ok(rep.includes('زبون ب') && !rep.includes('زبون أ'), 'accounts: filtered to one lab');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(fs.readFileSync(await dl.path()).subarray(0, 5).toString('latin1') === '%PDF-', 'accounts: the report as PDF');

  // ── Accounts and statistics: the statistics ──
  await p.goto(B + '/accounts/stats'); await p.waitForSelector('text=القطع المبيوعة لكل قسم', { timeout: 20000 });
  const st = await p.locator('main').innerText();
  ok(st.includes('Test Device') && st.includes('زبون أ'), 'statistics: kits per device and the active labs');
  await p.goto(B + '/accounts/labs'); await p.waitForSelector('text=إحصائية الزبائن الفعّالة');
  const rowA = (await p.locator('tr', { hasText: 'زبون أ' }).innerText()).split(/\t|\n/).map((x) => x.trim());
  ok(rowA.includes('2'), `active labs: kits bought by the lab, 1 + 1 free (${rowA.join(' | ')})`);

  // ── Sales station's extended settings: reps, invoice table, QR, pre-printed paper, board options ──
  await p.goto(B + '/station/settings#board'); await p.waitForSelector('[data-testid="prefs-reps"]');
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب الفحص'); await p.click('[data-testid="prefs-reps"] button:has-text("إضافة")');
  await p.check('[data-testid="pref-collapse"]');
  ok(await p.getByTestId('badge-board').count() === 1, 'each section shows how many of its options are on');
  await p.goto(B + '/station/settings#print'); await p.waitForSelector('[data-testid="prefs-table"]');
  ok(await p.getByTestId('settings-preview').locator('table[data-layout]').count() === 1, 'a sample invoice previews the print options beside them');
  await p.locator('[data-testid="prefs-table"] button:has-text("شبكة كاملة")').click();
  ok(await p.getByTestId('settings-preview').locator('table[data-layout="grid"]').count() === 1, 'the preview follows a change at once');
  await p.check('[data-testid="pref-qr"]');
  await p.check('[data-testid="pref-preprinted"]');
  await p.waitForTimeout(300);
  const prefs = await kv(p, 'station.prefs.v1');
  ok(prefs.reps[0] === 'مندوب الفحص' && prefs.tableLayout === 'grid' && prefs.qrOn && prefs.prePrinted && prefs.collapseGroups, 'station options saved at once');
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  ok(await p.locator('[data-testid="board-item"]').count() === 0, 'device groups folded on the board');
  await p.selectOption('[data-testid="board-rep"]', 'مندوب الفحص');
  await boardSale(p, 'زبون الإعدادات', [{ item: 'Test Kit', qty: 1 }]);
  ok((await kv(p, 'station.sales.v1')).some((s) => s.rep === 'مندوب الفحص'), 'the sale keeps its sales rep');
  const prev = p.getByTestId('board-preview');
  ok((await prev.innerText()).includes('مندوب الفحص'), 'the rep is printed on the invoice');
  ok(await prev.locator('table[data-layout="grid"]').count() === 1, 'the invoice table uses the chosen style');
  ok(await prev.getByTestId('doc-preprinted').count() === 1 && await prev.locator('header').count() === 0, 'pre-printed paper: no letterhead printed');
  ok(await prev.locator('[data-testid="doc-qr"] img').waitFor({ timeout: 5000 }).then(() => true, () => false), 'the QR code is on the invoice');

  await p.goto(B + '/accounts/report'); await p.waitForSelector('[data-testid="accounts-rep"]');
  await p.selectOption('[data-testid="accounts-rep"]', 'مندوب الفحص'); await p.waitForTimeout(400);
  const repDoc = await p.locator('#doc-sheet').innerText();
  ok(repDoc.includes('المندوب: مندوب الفحص') && repDoc.includes('زبون الإعدادات') && !repDoc.includes('زبون أ'), 'accounts report filtered by sales rep');

  // ── A custom side-menu page («واجهات مخصّصة») ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  p.removeAllListeners('dialog'); p.once('dialog', (d) => d.accept('قائمة الأسعار الخاصة'));
  await p.click('aside button:has-text("إضافة واجهة")');
  await p.waitForURL(/\/station\/page\//);
  p.on('dialog', (d) => d.accept());
  await p.fill('textarea', 'سعر خاص لزينب علي'); await p.click('button:has-text("حفظ")'); await p.waitForTimeout(300);
  ok((await kv(p, 'station.pages.v1'))[0].content === 'سعر خاص لزينب علي' && await p.locator('aside a', { hasText: 'قائمة الأسعار الخاصة' }).count() === 1, 'custom page added to the side menu and saved');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
