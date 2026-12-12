// Devices & materials guide: seeded devices, quick-add from the sales station, a device saved with a
// test, its materials come live from the sales station, slideshow, printed manual, backup + restore.
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const fresh = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const p = await fresh();

  // A sale gives the sales station a device («Test Device») with one item («Test Kit»).
  await sellTo(p, 'زبون الدليل');

  await p.goto(B + '/guide'); await p.waitForSelector('[data-testid="guide-card"]', { timeout: 20000 });
  ok((await p.getByTestId('guide-card').count()) === 3, 'guide: three example devices on first run');
  const strip = p.getByTestId('station-missing');
  ok(await strip.getByText('Test Device').count() > 0, 'guide: sales-station device without a guide is offered');
  await strip.getByRole('button', { name: /Test Device/ }).click(); await p.waitForTimeout(500);
  ok((await p.getByTestId('guide-card').count()) === 4, 'guide: quick-add creates the device card');

  // Open it, edit: add a supported test.
  await p.locator('[data-testid="guide-card"]', { hasText: 'Test Device' }).first().click();
  await p.waitForSelector('[data-testid="guide-device-name"]', { timeout: 20000 });
  await p.click('a:has-text("تعديل")'); await p.waitForSelector('[data-testid="guide-name"]', { timeout: 20000 });
  await p.click('[data-testid="guide-add-test"]');
  await p.fill('input[placeholder="اسم المكوّن"]', 'نياسيناميد الدليل');
  await p.fill('input[placeholder="Niacinamide"]', 'Niacinamide');
  await p.click('[data-testid="guide-save"]'); await p.waitForURL(/\/guide\/device\//, { timeout: 15000 });

  await p.click('[data-testid="guide-tab-materials"]');
  ok((await p.getByTestId('guide-station-materials').innerText()).includes('Test Kit'), 'guide: materials come from the sales station');
  await p.click('[data-testid="guide-tab-tests"]');
  ok((await p.getByTestId('guide-tests').innerText()).includes('نياسيناميد الدليل'), 'guide: the ingredient is shown');
  const saved = ((await kv(p, 'guide.devices.v1')) || []).find((d) => d.name === 'Test Device');
  ok(saved && saved.version === 2 && saved.tests.length === 1, 'guide: saved with a new version');

  // Slideshow opens and closes.
  await p.click('[data-testid="guide-present"]'); await p.waitForTimeout(600);
  ok((await p.locator('body').innerText()).includes('Test Device'), 'guide: slideshow opens');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // Printed guide of one device.
  await p.emulateMedia({ media: 'print' });
  ok((await p.locator('.sop-doc').innerText()).includes('نياسيناميد الدليل'), 'guide: the printed guide carries the ingredient');
  await p.emulateMedia({ media: 'screen' });

  // Whole manual.
  await p.goto(B + '/guide/manual'); await p.waitForSelector('button:has-text("طباعة")', { timeout: 20000 });
  ok((await p.locator('body').innerText()).includes('4 قسم'), 'guide: manual lists every device');

  // Backup → clean browser → restore.
  await p.goto(B + '/guide/settings#backup'); await p.waitForTimeout(1200);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("تصدير نسخة احتياطية")')]);
  const file = await dl.path();
  const q = await fresh();
  await q.goto(B + '/guide/settings#backup'); await q.waitForTimeout(1200);
  await q.setInputFiles('input[type=file][accept*="json"]', file); await q.waitForTimeout(2500);
  ok(((await kv(q, 'guide.devices.v1')) || []).some((d) => d.name === 'Test Device' && d.tests.length === 1), 'guide: backup restores the device');

  ok(errs.length === 0, `guide: no page errors ${errs.join(' | ')}`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
