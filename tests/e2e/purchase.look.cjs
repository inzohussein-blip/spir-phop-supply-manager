// The purchase entry and its log, made easier to read: a dividing line with the device's name where
// the lines move to another device («فوجي» above, «أون كول» below); in the log each supplier («مكتب»)
// in a colour of its own and each purchase's materials on a line per device; and an invoice's PDF named
// after its lab.
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  const buy = async (supplier, lines) => {
    await p.goto(B + '/station/receive'); await p.waitForSelector('[data-testid="purchase-form"]', { timeout: 20000 });
    await p.fill('input[aria-label="اسم المورّد"]', supplier);
    for (let i = 0; i < lines.length; i++) {
      const n = i + 1;
      if (i > 0) await p.click('[data-testid="purchase-add-row"]');
      await p.fill(`input[aria-label="جهاز السطر ${n}"]`, lines[i][0]);
      await p.fill(`input[aria-label="مادة السطر ${n}"]`, lines[i][1]);
      await p.locator(`input[aria-label="عدد السطر ${n}"]`).fill('2');
      await p.fill(`input[aria-label="سعر السطر ${n}"]`, '1000');
    }
  };
  await buy('مكتب الأول', [['فوجي', 'Fuji A'], ['فوجي', 'Fuji B'], ['أون كول', 'OnCall C']]);
  const breaks = p.getByTestId('device-break');
  ok(await breaks.count() === 1 && (await breaks.first().innerText()).includes('أون كول'), 'a dividing line with the device\'s name where the lines move from «فوجي» to «أون كول» (only there)');
  await p.click('[data-testid="purchase-save"]'); await p.waitForSelector('[data-testid="receive-msg"]', { timeout: 10000 });
  await buy('مكتب الثاني', [['فوجي', 'Fuji A']]);
  await p.click('[data-testid="purchase-save"]'); await p.waitForSelector('[data-testid="receive-msg"]', { timeout: 10000 });

  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-entry"]', { timeout: 20000 });
  await p.click('[data-testid="entry-kind-purchase"]'); await p.waitForSelector('input[aria-label="اسم المورّد"]');
  await p.click('[data-testid="view-purchases"]'); await p.waitForSelector('[data-testid="purchases-log"]');
  const pills = await p.getByTestId('purchase-supplier').evaluateAll((els) => els.map((e) => [e.textContent, getComputedStyle(e).backgroundColor]));
  const colorOf = (name) => pills.find(([t]) => t === name)?.[1];
  ok(pills.length === 2 && colorOf('مكتب الأول') && colorOf('مكتب الثاني') && colorOf('مكتب الأول') !== colorOf('مكتب الثاني'), `each office in a colour of its own (${pills.map(([t, c]) => `${t}: ${c}`).join(' · ')})`);
  const groups = await p.locator('[data-testid="purchase-device-group"]').allInnerTexts();
  ok(groups.some((g) => g.startsWith('فوجي:') && g.includes('Fuji A') && g.includes('Fuji B')) && groups.some((g) => g.startsWith('أون كول:') && g.includes('OnCall C')), 'a purchase\'s materials on a line per device');

  // The invoice's PDF is named after its lab.
  await sellTo(p, 'مختبر الدريمي');
  const sale = (await kv(p, 'station.sales.v1')).at(-1);
  await p.goto(B + `/station/invoice/${sale.id}`); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(dl.suggestedFilename() === `مختبر الدريمي - ${sale.sale_ref || sale.sale_no}.pdf`, `the PDF is named after the lab (${dl.suggestedFilename()})`);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
