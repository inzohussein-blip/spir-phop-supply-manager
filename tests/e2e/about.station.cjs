// «عن التطبيق»: a station that explains the app and each station with simplified pictures — a sidebar
// like the others, fixed text, very simple settings — and, on the welcome page, who SPIR is, the
// privacy policy and the disclaimer. Then «محطة المزامنة»'s pages and its «الحماية» switch, and a
// station's own PIN.
const { B, ok, launch, done, resetLocal } = require('./lib.cjs');
const SLUGS = ['', 'start', 'station', 'report', 'accounts', 'letters', 'guide', 'store', 'roster', 'reps', 'sync', 'admin', 'data', 'tips', 'faq', 'support'];
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await p.goto(B + '/welcome');

  // ── The welcome page: about SPIR, privacy, disclaimer ──
  await p.waitForSelector('[data-testid="welcome-footer"]', { timeout: 20000 });
  ok((await p.getByTestId('about-spir').innerText()).includes('شركات تجهيز المختبرات'), 'welcome: who SPIR is');
  await p.locator('[data-testid="privacy"] summary').click();
  const privacy = await p.getByTestId('privacy').innerText();
  ok(privacy.includes('قاعدة بيانات الشركة الخاصة') && privacy.includes('منفصلة عن غيرها') && privacy.includes('بصمته'), 'the privacy policy: own database, companies kept apart, only hashes');
  await p.locator('[data-testid="disclaimer"] summary').click();
  const disc = await p.getByTestId('disclaimer').innerText();
  ok(disc.includes('نحن لا نتحمل أي مسؤولية') && disc.includes('كتب التخويل') && disc.includes('دليل الأجهزة والمواد'), 'the disclaimer, for a supply company');
  ok(await p.getByTestId('site-theme').count() === 1, 'the look for the whole site');

  // ── The theme: classic by default; the new green look on choice, back to classic exactly ──
  if (process.env.UI !== 'new') {
    const uiAttr = () => p.evaluate(() => document.documentElement.getAttribute('data-ui'));
    ok(await uiAttr() === null && await p.getByTestId('ui-classic').getAttribute('aria-checked') === 'true', 'theme: the classic look is the default');
    await p.click('[data-testid="ui-new"]');
    ok(await uiAttr() === 'new' && await p.evaluate(() => localStorage.getItem('supply-ui')) === 'new', 'theme: the new green look is chosen and kept on this device');
    const brand = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-brand').trim().toLowerCase());
    ok(await brand() === '#14733f' && await p.getByTestId('accent-green').getAttribute('aria-checked') === 'true', 'theme: green is the new look\'s default colour');
    await p.click('[data-testid="accent-blue"]');
    ok(await p.evaluate(() => document.documentElement.getAttribute('data-accent')) === 'blue' && await brand() === '#1d4ed8' && await p.evaluate(() => localStorage.getItem('supply-ui-accent')) === 'blue', 'theme: a blue accent swaps the colours and is kept');
    await p.reload(); await p.waitForSelector('[data-testid="ui-switch"]');
    ok(await uiAttr() === 'new' && await p.getByTestId('ui-new').getAttribute('aria-checked') === 'true', 'theme: still the new look after a reload');
    ok(await brand() === '#1d4ed8' && await p.getByTestId('accent-blue').getAttribute('aria-checked') === 'true', 'theme: still blue after a reload (set before the first paint)');
    await p.click('[data-testid="accent-purple"]');
    ok(await brand() === '#6d28d9', 'theme: purple');
    await p.goto(B + '/sync'); await p.waitForSelector('[data-testid="side-new"]', { timeout: 20000 });
    ok(await p.getByTestId('ui-topbar').isVisible(), 'theme: a station wears the floating menu and the top bar');
    await p.keyboard.press('Control+k'); await p.waitForSelector('[data-testid="ui-palette"]');
    await p.keyboard.type('المزامنة بملف'); await p.keyboard.press('Enter');
    await p.waitForURL(/\/sync\/file/, { timeout: 20000 });
    ok(true, 'theme: ⌘K finds a page of the station and opens it');
    await p.goto(B + '/welcome'); await p.click('[data-testid="ui-classic"]');
    ok(await uiAttr() === null && await p.evaluate(() => localStorage.getItem('supply-ui')) === null, 'theme: back to the classic look');
    await p.goto(B + '/sync'); await p.waitForSelector('aside nav a', { timeout: 20000 });
    ok(await p.getByTestId('side-new').count() === 0 && await p.getByTestId('ui-topbar').count() === 0, 'theme: the classic station, with nothing of the new look');
    ok(await p.evaluate(() => getComputedStyle(document.querySelector('.sync') || document.body).getPropertyValue('--color-brand').trim().toLowerCase()) !== '#6d28d9', 'theme: the chosen colour does not touch the classic look');
    await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="ui-switch"]');
    ok(await p.getByTestId('accent-green').isDisabled(), 'theme: the colours wait for the new look');
    await p.evaluate(() => localStorage.removeItem('supply-ui-accent'));
    await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="welcome-footer"]');
  }

  // ── «عن التطبيق» from the welcome page ──
  await p.click('[data-testid="about-card"]');
  await p.waitForSelector('[data-testid="about-page"]', { timeout: 20000 });
  ok(new URL(p.url()).pathname === '/about', 'the welcome page opens «عن التطبيق»');
  const nav = await p.locator('aside nav a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok(nav.length === SLUGS.length + 2 && nav[0] === '/about' && nav.includes('/about/reps') && nav.includes('/about/status') && nav[nav.length - 1] === '/about/settings', `a sidebar with every page, «حالة الخدمة» and the settings (${nav.length})`);
  const home = await p.locator('main').innerText();
  ok(['محطة البيع', 'الحسابات والإحصائيات', 'كتب التخويل', 'الأجهزة والصيانة', 'المشتريات والمخزن', 'الكادر والدوام', 'المندوبون', 'المزامنة'].every((s) => home.includes(s)), 'the overview lists every station');
  ok(await p.locator('main [data-art="hub"] svg').count() === 1, 'with a picture of the stations');

  let arts = 0; const empty = [];
  for (const s of SLUGS) {
    await p.goto(B + '/about' + (s ? '/' + s : '')); await p.waitForSelector('[data-testid="about-page"]', { timeout: 20000 }).catch((e) => { throw new Error(`/about/${s}: ${e.message.split('\n')[0]}`); });
    if (!(await p.locator('main section').count())) empty.push(s || 'home');
    arts += await p.locator('main [data-art]').count();
  }
  ok(empty.length === 0, `every page has its explanation (${SLUGS.length} pages${empty.length ? '; empty: ' + empty.join(', ') : ''})`);
  ok(arts >= 15, `simplified pictures (${arts})`);
  await p.goto(B + '/about/reps');
  const reps = await p.locator('main').innerText();
  ok(reps.includes('نشر للمندوبين') && reps.includes('عرض سعر') && (await p.locator('main [data-art="reps"]').count()) === 1, 'a station in detail (the reps and their phone window, with its picture)');
  ok((await p.locator('[data-testid="about-open"]').getAttribute('href')) === '/welcome', 'the station\'s button leads to the welcome page');
  await p.click('[data-testid="about-next"]'); await p.waitForURL(/\/about\/sync$/);
  ok(true, 'the next page follows');
  await p.goto(B + '/about/faq');
  const q = p.locator('[data-testid="about-faq"] details').first();
  await q.locator('summary').click();
  ok(await q.evaluate((d) => d.open), 'a question opens to its answer');
  await p.goto(B + '/about/support');
  ok((await p.locator('main').innerText()).includes('07803993585'), 'the support number');
  const editable = await p.evaluate(() => document.querySelectorAll('main input, main textarea, main select, main [contenteditable="true"]').length);
  ok(editable === 0, 'the text cannot be changed (no fields on the pages)');
  await p.goto(B + '/about/settings'); await p.waitForSelector('[data-testid="about-text-size"]', { timeout: 20000 });
  await p.click('[data-testid="about-text-size"] button:has-text("كبير")');
  ok(await p.locator('main').getAttribute('data-text-size') === 'large', 'a larger text size at once');
  await p.goto(B + '/about/store'); await p.waitForSelector('[data-testid="about-page"]');
  ok(await p.locator('main').getAttribute('data-text-size') === 'large', 'kept on the other pages');

  // ── «محطة المزامنة»: its pages and «الحماية» ──
  await p.goto(B + '/sync'); await p.waitForSelector('[data-testid="sync-counts"]', { timeout: 20000 });
  const side = await p.locator('aside nav a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok(['/sync', '/sync/file', '/sync/auto', '/sync/log', '/sync/settings'].every((h) => side.includes(h)), 'the sync station has its pages in a side menu');
  await p.goto(B + '/sync/settings'); await p.waitForSelector('[data-testid="sync-master"]', { timeout: 20000 });
  await p.click('[data-testid="sync-master"] button:has-text("إيقاف المزامنة")');
  ok((await p.getByTestId('sync-master-state').innerText()).includes('موقوفة'), 'sync switched off on this computer');
  await p.goto(B + '/sync/file'); await p.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
  ok(await p.getByTestId('sync-paused').count() === 1 && await p.getByTestId('sync-export').isDisabled(), 'while off: no sync file leaves this computer');
  await p.goto(B + '/sync/settings'); await p.waitForSelector('[data-testid="sync-master"]');
  await p.click('[data-testid="sync-master"] button:has-text("تشغيل المزامنة")');
  await p.goto(B + '/sync/file'); await p.waitForSelector('[data-testid="sync-export"]');
  ok(await p.getByTestId('sync-paused').count() === 0 && !(await p.getByTestId('sync-export').isDisabled()), 'switched on again');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="sync-export"]')]);
  ok(!!(await dl.path()), 'a sync file');
  await p.goto(B + '/sync/log'); await p.waitForSelector('[data-testid="sync-log"]');
  ok((await p.getByTestId('sync-log').innerText()).includes('تصدير ملف'), 'the sync log has it');

  // ── A station's own PIN (asked in a new window, wrong refused) ──
  await p.goto(B + '/roster/settings#look'); await p.waitForSelector('[data-testid="pin-card"]', { timeout: 20000 });
  await p.click('[data-testid="pin-card"] button:has-text("تفعيل رمز الدخول")');
  await p.fill('input[aria-label="الرمز الجديد"]', '٤٤٥٥'); await p.fill('input[aria-label="تأكيد الرمز"]', '4455'); await p.click('button:has-text("حفظ الرمز")');
  const w = await ctx.newPage(); w.on('pageerror', (e) => errs.push(`${w.url()} ${e.message.slice(0, 140)}`));
  await w.goto(B + '/roster'); await w.waitForSelector('[data-testid="pin-gate"]', { timeout: 15000 });
  ok(true, 'a new window asks the station\'s PIN');
  await w.fill('input[aria-label="رمز الدخول"]', '1234'); await w.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w.locator('text=رمز غير صحيح').isVisible(), 'a wrong PIN is refused');
  await w.fill('input[aria-label="رمز الدخول"]', '4455'); await w.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w.locator('[data-testid="pin-gate"]').count() === 0, 'the PIN (typed with Arabic digits when set) opens it');
  await w.goto(B + '/accounts'); await w.waitForTimeout(1200);
  ok(await w.locator('[data-testid="pin-gate"]').count() === 0, 'other stations have no PIN unless set for them');

  // ── Pages moved out of the sales station keep its PIN ──
  await p.goto(B + '/station/settings#look'); await p.waitForSelector('[data-testid="pin-card"]', { timeout: 20000 });
  await p.click('[data-testid="pin-card"] button:has-text("تفعيل رمز الدخول")');
  await p.fill('input[aria-label="الرمز الجديد"]', '6677'); await p.fill('input[aria-label="تأكيد الرمز"]', '6677'); await p.click('button:has-text("حفظ الرمز")');
  const w2 = await ctx.newPage(); w2.on('pageerror', (e) => errs.push(`${w2.url()} ${e.message.slice(0, 140)}`));
  await w2.goto(B + '/store'); await w2.waitForTimeout(1200);
  const storeOpen = await w2.locator('[data-testid="pin-gate"]').count() === 0;
  await w2.goto(B + '/store/inventory'); await w2.waitForSelector('[data-testid="pin-gate"]', { timeout: 15000 }).catch(() => {});
  ok(storeOpen && (await w2.getByTestId('pin-gate').innerText().catch(() => '')).includes('محطة البيع'), 'the stock page (now in «المشتريات والمخزن») asks the sales station\'s PIN; the rest of the station does not');
  await w2.fill('input[aria-label="رمز الدخول"]', '6677'); await w2.click('[data-testid="pin-gate"] button:has-text("دخول")');
  ok(await w2.locator('[data-testid="pin-gate"]').count() === 0, 'and that PIN opens it');

  // ── Light by default in every window, even on a computer set to dark ──
  const darkPc = await b.newContext({ colorScheme: 'dark', viewport: { width: 1280, height: 900 } });
  const dp = await darkPc.newPage();
  await dp.goto(B + '/welcome'); await resetLocal(dp, { 'local.activation.v1': 'legacy' });
  const lightIn = [];
  for (const path of ['/welcome', '/station', '/sync', '/reps', '/about', '/mandoob', '/license']) {
    await dp.goto(B + path); await dp.waitForTimeout(700);
    if ((await dp.evaluate(() => document.documentElement.getAttribute('data-theme'))) !== 'dark') lightIn.push(path);
  }
  ok(lightIn.length === 7, `light by default on a dark computer (${lightIn.join(' ')})`);
  await dp.goto(B + '/welcome'); await dp.click('[data-testid="site-theme"] button:has-text("تلقائي")'); await dp.waitForTimeout(300);
  ok(await dp.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', '«تلقائي» chosen on the welcome page follows the computer');
  await dp.goto(B + '/sync'); await dp.waitForTimeout(700);
  ok(await dp.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'and the stations follow it');
  await darkPc.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
