// The other supply stations on the same device: Settings shaping the documents (company name,
// hidden columns, logo, letter text), the accounts report (totals, lab filter), the statistics
// (devices, active labs) and the authorization letters (new, edit, PDF, delete).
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
  await sellTo(p, 'مختبر أ', { free: 1 });
  await sellTo(p, 'مختبر ب');

  // ── Settings: the company and the letterhead (lab-station style: saved on leaving a field, no tabs) ──
  await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="set-company"]', { timeout: 20000 });
  ok(await p.locator('[data-testid="settings-nav"] [data-section="letterhead"]').count() === 1 && await p.locator('button:has-text("الهوية والشعار")').count() === 0, 'the letterhead has its own sections in the side column (no tabs on top)');
  await p.fill('[data-testid="set-company"]', 'شركة الاختبار للتجهيز'); await p.locator('[data-testid="set-company"]').blur();
  ok(await p.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid="settings-saved"]')).opacity === '1', null, { timeout: 3000 }).then(() => true, () => false), '«حُفظ» shows when a field is left');
  await p.click('[data-testid="settings-nav"] [data-section="letterhead"]');
  await p.uncheck('[data-testid="set-show-device"]');
  ok(await p.getByTestId('letters-moved').count() === 1, 'the letter\'s texts are no longer in the sales station (a link to the letters station)');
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
  ok(!(await inv.locator('th', { hasText: 'الجهاز' }).count()), 'the hidden «device» column is gone');
  ok(await inv.locator('header img').count() === 1, 'the logo is on the letterhead');

  // ── Accounts and statistics: the report ──
  await p.goto(B + '/accounts/report'); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  let rep = await p.locator('#doc-sheet').innerText();
  ok(rep.includes('مختبر أ') && rep.includes('مختبر ب') && rep.includes('200,000'), 'accounts: both labs and the total sold (200,000)');
  ok(rep.includes('صافي الأرباح') && rep.includes('20,000'), 'accounts: net profit = 200,000 − 3 × 60,000');
  const labB = (await kv(p, 'station.labs.v1')).find((l) => l.name === 'مختبر ب').id;
  await p.selectOption('[data-testid="accounts-lab"]', labB); await p.waitForTimeout(400);
  rep = await p.locator('#doc-sheet').innerText();
  ok(rep.includes('مختبر ب') && !rep.includes('مختبر أ'), 'accounts: filtered to one lab');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(fs.readFileSync(await dl.path()).subarray(0, 5).toString('latin1') === '%PDF-', 'accounts: the report as PDF');

  // ── Accounts and statistics: the statistics ──
  await p.goto(B + '/accounts/stats'); await p.waitForSelector('text=الكتات المبيوعة لكل جهاز', { timeout: 20000 });
  const st = await p.locator('main').innerText();
  ok(st.includes('Test Device') && st.includes('مختبر أ'), 'statistics: kits per device and the active labs');
  await p.goto(B + '/accounts/labs'); await p.waitForSelector('text=إحصائية المختبرات الفعّالة');
  const rowA = (await p.locator('tr', { hasText: 'مختبر أ' }).innerText()).split(/\t|\n/).map((x) => x.trim());
  ok(rowA.includes('2'), `active labs: kits bought by the lab, 1 + 1 free (${rowA.join(' | ')})`);

  // ── Authorization letters (in the sales station): their texts in its settings, the fuller letter ──
  await p.goto(B + '/station/settings#letters'); await p.waitForSelector('[data-testid="letter-settings"]', { timeout: 20000 });
  await p.fill('input[aria-label="الخاتمة"]', 'وتقبلوا فائق الاحترام');
  await p.fill('input[aria-label="مدة الكتاب"]', '10');
  await p.selectOption('select[aria-label="محافظة البداية"]', 'بغداد');
  await p.click('[data-testid="letter-settings-save"]'); await p.waitForTimeout(400);
  const ls = await kv(p, 'letters.settings.v1');
  ok(ls.closing === 'وتقبلوا فائق الاحترام' && ls.validDays === 10 && ls.fromGov === 'بغداد', 'letters: the letter\'s closing, validity and starting governorate saved there');

  await p.goto(B + '/station/letters/new'); await p.waitForSelector('[data-testid="letter-form"]', { timeout: 20000 });
  const lf = p.getByTestId('letter-form');
  ok((await lf.locator('select[name=from_gov]').inputValue()) === 'بغداد' && !!(await lf.locator('input[name=valid_to]').inputValue()), 'a new letter starts from Baghdad, valid for the set days');
  await lf.locator('input[name=recipient]').fill('مذخر الرافدين');
  await lf.locator('select[name=to_gov]').selectOption('البصرة');
  await lf.locator('input[name=destination]').fill('مختبر الشفاء');
  await lf.locator('input[name=purpose]').fill('توصيل ونصب');
  await lf.locator('input[name=authorized_name]').fill('علي حسن');
  await lf.locator('input[name=authorized_id]').fill('199012345678');
  await lf.locator('input[name=phone]').fill('07701234567');
  await lf.locator('input[name=driver]').fill('حسين علي');
  await lf.locator('input[name=plate]').fill('بغداد 12345');
  await lf.locator('input[aria-label="المادة 1"]').fill('Glucose');
  await lf.locator('input[aria-label="الكمية 1"]').fill('2');
  await lf.locator('button:has-text("إضافة سطر")').click();
  await lf.locator('input[aria-label="المادة 2"]').fill('Mindray BS-240');
  await lf.locator('input[aria-label="الرقم التسلسلي 2"]').fill('BS240-99812');
  await lf.getByRole('button', { name: /حفظ/ }).click();
  await p.waitForURL(/\/letters\/view\//);
  let lt = await p.locator('#doc-sheet').innerText();
  ok(lt.includes('مذخر الرافدين') && lt.includes('علي حسن') && lt.includes('199012345678'), 'letter: recipient, person, ID');
  ok(lt.includes('من محافظة بغداد إلى محافظة البصرة') && lt.includes('مختبر الشفاء') && lt.includes('توصيل ونصب') && lt.includes('يسري هذا التخويل'), 'letter: the route, destination, purpose and validity in its sentence');
  ok(lt.includes('بغداد 12345') && lt.includes('حسين علي') && lt.includes('07701234567'), 'letter: the bearer\'s phone, driver and plate');
  ok(lt.includes('BS240-99812') && lt.includes('Glucose'), 'letter: the items with the serial number');
  ok(lt.includes('شركة الاختبار للتجهيز') && lt.includes('وتقبلوا فائق الاحترام'), 'letter: company letterhead, and the closing from the letters station');
  ok(await p.locator('#doc-sheet [data-testid="doc-qr"]').count() === 1, 'letter: a code to check it is genuine');
  ok((await kv(p, 'letters.letters.v1'))[0].letter_no.endsWith('/1'), 'letter numbered automatically');
  await p.getByRole('link', { name: /تعديل/ }).click(); await p.waitForSelector('[data-testid="letter-form"]');
  await p.getByTestId('letter-form').locator('input[name=authorized_name]').fill('علي حسن محمد');
  await p.getByTestId('letter-form').getByRole('button', { name: /حفظ/ }).click();
  await p.waitForURL(/\/letters\/view\//);
  await p.waitForSelector('#doc-sheet');
  lt = await p.locator('#doc-sheet').innerText();
  ok(lt.includes('علي حسن محمد') && lt.includes('BS240-99812') && (await kv(p, 'letters.letters.v1')).length === 1, 'letter edited in place (its items kept)');
  const [dl3] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(fs.readFileSync(await dl3.path()).subarray(0, 5).toString('latin1') === '%PDF-', 'letter as PDF');

  // Cancel → «ملغى» across the page; a new issue → the next number, in force.
  const firstUrl = p.url();
  await p.click('[data-testid="letter-cancel"]'); await p.waitForTimeout(500);
  ok((await p.getByTestId('letter-view-state').innerText()).includes('ملغى') && await p.locator('[data-testid="letter-cancelled"]').count() === 1 && await p.locator('#doc-sheet [data-testid="doc-qr"]').count() === 0, 'cancelled: marked across the page, no check code');
  await p.click('[data-testid="letter-reissue"]'); await p.waitForURL((u) => u.pathname.startsWith('/station/letters/view/') && u.href !== firstUrl);
  ok((await p.getByTestId('letter-view-state').innerText()).includes('ساري') && (await p.locator('#doc-sheet').innerText()).includes('/2'), 'issued again: a new number, in force');
  await p.goto(B + '/station/letters'); await p.waitForSelector('[data-testid="letters-list"]');
  const states = await p.getByTestId('letter-state').allInnerTexts();
  ok(states.includes('ملغى') && states.includes('ساري'), 'the list shows each letter\'s state');
  await p.goto(firstUrl); await p.waitForSelector('#doc-sheet');
  await p.getByRole('button', { name: /حذف/ }).click(); await p.waitForURL(/\/letters$/);
  ok(((await kv(p, 'letters.letters.v1')) || []).length === 1, 'letter deleted');
  await p.goto(B + '/letters'); await p.waitForURL(/\/station\/letters$/, { timeout: 15000 }).catch(() => {});
  await p.waitForSelector('aside a[href="/station/letters"]', { timeout: 15000 }).catch(() => {});
  ok(new URL(p.url()).pathname === '/station/letters' && await p.locator('aside a[href="/station/letters"]').count() >= 1, 'the old letters link opens them in the sales station, listed in its menu');
  await p.goto(B + '/station/settings#features'); await p.waitForSelector('[data-testid="feat-letters"]');
  await p.uncheck('[data-testid="feat-letters"]'); await p.waitForTimeout(300);
  await p.goto(B + '/station/letters'); await p.waitForSelector('[data-testid="letters-off"]', { timeout: 15000 }).catch(() => {});
  ok(await p.getByTestId('letters-off').count() === 1 && await p.locator('aside a[href="/station/letters"]').count() === 0, 'switched off from the features: the letters leave the menu');
  await p.goto(B + '/station/settings#features'); await p.waitForSelector('[data-testid="feat-letters"]');
  await p.check('[data-testid="feat-letters"]'); await p.waitForTimeout(300);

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
  await boardSale(p, 'مختبر الإعدادات', [{ item: 'Test Kit', qty: 1 }]);
  ok((await kv(p, 'station.sales.v1')).some((s) => s.rep === 'مندوب الفحص'), 'the sale keeps its sales rep');
  const prev = p.getByTestId('board-preview');
  ok((await prev.innerText()).includes('مندوب الفحص'), 'the rep is printed on the invoice');
  ok(await prev.locator('table[data-layout="grid"]').count() === 1, 'the invoice table uses the chosen style');
  ok(await prev.getByTestId('doc-preprinted').count() === 1 && await prev.locator('header').count() === 0, 'pre-printed paper: no letterhead printed');
  ok(await prev.locator('[data-testid="doc-qr"] img').waitFor({ timeout: 5000 }).then(() => true, () => false), 'the QR code is on the invoice');

  await p.goto(B + '/accounts/report'); await p.waitForSelector('[data-testid="accounts-rep"]');
  await p.selectOption('[data-testid="accounts-rep"]', 'مندوب الفحص'); await p.waitForTimeout(400);
  const repDoc = await p.locator('#doc-sheet').innerText();
  ok(repDoc.includes('المندوب: مندوب الفحص') && repDoc.includes('مختبر الإعدادات') && !repDoc.includes('مختبر أ'), 'accounts report filtered by sales rep');

  // ── A custom side-menu page («واجهات مخصّصة») ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  p.removeAllListeners('dialog'); p.once('dialog', (d) => d.accept('قائمة الأسعار الخاصة'));
  await p.click('aside button:has-text("إضافة واجهة")');
  await p.waitForURL(/\/station\/page\//);
  p.on('dialog', (d) => d.accept());
  await p.fill('textarea', 'سعر خاص لمختبر الشفاء'); await p.click('button:has-text("حفظ")'); await p.waitForTimeout(300);
  ok((await kv(p, 'station.pages.v1'))[0].content === 'سعر خاص لمختبر الشفاء' && await p.locator('aside a', { hasText: 'قائمة الأسعار الخاصة' }).count() === 1, 'custom page added to the side menu and saved');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
