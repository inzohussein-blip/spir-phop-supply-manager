// «محطة المزامنة»: two computers of the same company exchange sync files — what one lacks is added,
// a record changed later on the other is taken, one deleted later on the other is deleted, bringing
// the same file in twice changes nothing, and a computer's own file is refused.
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const computer = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const labs = async (p) => ((await kv(p, 'station.labs.v1')) || []);
  const exportFrom = async (p, name) => {
    await p.goto(B + '/sync/file'); await p.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
    if (name) { await p.fill('input[aria-label="اسم الحاسوب"]', name); await p.locator('input[aria-label="اسم الحاسوب"]').blur(); }
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-testid="sync-export"]')]);
    return dl.path();
  };
  const importInto = async (p, file) => {
    await p.goto(B + '/sync/file'); await p.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
    await p.setInputFiles('[data-testid="sync-file"]', file);
    // The file is shown (from where, what it holds) before it is brought in.
    await p.waitForSelector('[data-testid="sync-preview"]', { timeout: 15000 });
    await p.click('[data-testid="sync-apply"]');
    await p.waitForSelector('[data-testid="sync-result"]', { timeout: 15000 });
    return p.getByTestId('sync-result').innerText();
  };
  const num = (text, word) => Number((text.match(new RegExp(`${word}\\s*(\\d+)`)) || [])[1]);

  const stamp = Date.now().toString(36);
  const LA = `مختبر الحاسوب الأول ${stamp}`, LB = `مختبر الحاسوب الثاني ${stamp}`;
  const A = await computer(), C = await computer();

  // The station is on the welcome page, open to every activated computer.
  await A.goto(B + '/welcome'); await A.waitForTimeout(800);
  ok(await A.locator('[data-testid="sync-card"]').count() === 1, 'welcome: «محطة المزامنة» among the stations');

  await sellTo(A, LA); await sellTo(C, LB);
  const fileA = await exportFrom(A, 'حاسوب المبيعات');
  await A.goto(B + '/sync'); await A.waitForSelector('[data-testid="sync-counts"]', { timeout: 20000 });
  ok((await A.getByTestId('sync-counts').innerText()).includes('محطة البيع'), 'this computer: its records per station');

  // ── C brings A's file in: A's lab and sale are added, C's own are kept ──
  const r1 = await importInto(C, fileA);
  ok(r1.includes('حاسوب المبيعات') && num(r1, 'أُضيف') >= 2, `C: A's records added (${r1.replace(/\s+/g, ' ')})`);
  const cl = await labs(C);
  ok(cl.some((l) => l.name === LA) && cl.some((l) => l.name === LB), 'C now has both labs');
  const sales = ((await kv(C, 'station.sales.v1')) || []).map((s) => s.lab_name);
  ok(sales.includes(LA) && sales.includes(LB), 'and both sales');
  await C.goto(B + '/sync'); await C.waitForSelector('[data-testid="sync-counts"]', { timeout: 20000 });
  ok((await C.getByTestId('sync-dupes').innerText().catch(() => '')).includes('test kit'), 'the item both computers entered as «Test Kit» is listed to merge by hand');
  const r2 = await importInto(C, fileA);
  ok(num(r2, 'أُضيف') === 0 && num(r2, 'حُدّث') === 0 && num(r2, 'حُذف') === 0, 'the same file again changes nothing');
  await C.goto(B + '/sync'); await C.waitForSelector('[data-testid="sync-log"]', { timeout: 20000 });
  ok((await C.getByTestId('sync-log').innerText()).includes('حاسوب المبيعات'), 'the sync log names the other computer');

  // ── Back to A; then A changes LA's phone and deletes LB: C follows ──
  const fileC = await exportFrom(C, 'حاسوب المخزن');
  const r3 = await importInto(A, fileC);
  ok((await labs(A)).some((l) => l.name === LB) && num(r3, 'أُضيف') >= 2, 'A gets C\'s lab and sale');
  ok(!(await importInto(A, (await exportFrom(A)))).includes('تمت'), 'a computer\'s own file is refused');
  await A.goto(B + '/station/labs'); await A.waitForSelector('button:has-text("إضافة مختبر")', { timeout: 20000 });
  await A.locator('tr', { hasText: LA }).first().locator('button[aria-label="تعديل"]').click();
  await A.getByRole('dialog').locator('input[name=phone]').fill('07809998877');
  await A.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click(); await A.waitForTimeout(800);
  await A.locator('tr', { hasText: LB }).first().locator('button[aria-label="حذف"]').click(); await A.waitForTimeout(1200);
  const r4 = await importInto(C, await exportFrom(A));
  const after = await labs(C);
  ok(after.find((l) => l.name === LA)?.phone === '07809998877' && num(r4, 'حُدّث') >= 1, `C takes the later change to LA (${r4.replace(/\s+/g, ' ')})`);
  ok(!after.some((l) => l.name === LB) && num(r4, 'حُذف') >= 1, 'and the deletion of LB');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
