// The accounts station's figures against exact numbers worked out by hand, through the real screens:
// a purchase (10 kits at 60,000), a sale of 2 kits at 100,000 plus 1 free (the free kit costs too),
// a second purchase deleted (the average cost goes back), and the first purchase edited to 50,000
// (its stock redone in its place) — then profit, net, kits and the stock value.
const { B, ok, launch, done, resetLocal, sellTo, nav, boardSale, stockEntry, kv, kvPut } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const KIT = 'Profit Kit', LAB = 'مختبر الأرقام', SUP = 'مورد الأرقام';
  const kit = async () => ((await kv(p, 'station.items.v1')) || []).find((i) => i.name === KIT);

  // ── 1. Bought: 10 kits at 60,000 (sale price 100,000) ──
  await p.goto(B + '/store');
  await stockEntry(p, [{ device: 'Figures Device', name: KIT, qty: 10, cost: 60000, sale: 100000 }], { supplier: SUP });
  ok((await kit())?.quantity === 10 && (await kit())?.cost === 60000, 'purchase: 10 kits at a cost of 60,000');

  // ── 2. Sold: 1 kit + 1 free, then 1 more kit → net 200,000, cost 3 × 60,000 = 180,000, profit 20,000 ──
  await sellTo(p, LAB, { item: KIT, price: '100000', free: 1 });
  await nav(p, '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await boardSale(p, LAB, [{ item: KIT }]);
  const sales = (await kv(p, 'station.sales.v1')) || [];
  ok(sales.reduce((a, s) => a + s.net_total, 0) === 200000 && sales.reduce((a, s) => a + s.cost_total, 0) === 180000, 'sales: net 200,000, cost 180,000 (the free kit costs 60,000 too)');
  ok((await kit())?.quantity === 7, 'stock: 7 kits left');

  // ── 3. A second purchase (10 at 80,000) moves the average; deleting it puts the cost back ──
  await p.goto(B + '/store');
  await stockEntry(p, [{ device: 'Figures Device', name: KIT, qty: 10, cost: 80000, sale: 100000 }], { supplier: SUP });
  ok((await kit())?.cost === Math.round((7 * 60000 + 10 * 80000) / 17), `average cost after the 2nd purchase (${(await kit())?.cost})`);
  await p.click('[data-testid="view-purchases"]');
  await p.locator('[data-testid="purchases-log"] tr', { hasText: '800,000' }).getByRole('button', { name: 'حذف العملية' }).click();
  await p.waitForTimeout(500);
  ok((await kit())?.quantity === 7 && (await kit())?.cost === 60000, `deleted: 7 kits and the cost back to 60,000 (was the bug: ${(await kit())?.cost})`);

  // ── 4. The first purchase edited: 50,000 a kit → its stock redone, the cost 50,000 ──
  await p.reload(); await p.click('[data-testid="view-purchases"]');
  await p.getByTestId('purchase-edit').first().click();
  await p.waitForSelector('[data-testid="purchase-editing"]');
  ok((await p.inputValue('input[aria-label="مادة السطر 1"]')) === KIT && (await p.inputValue('input[aria-label="عدد السطر 1"]')) === '10', 'edit: the purchase opens in the entry form');
  await p.fill('input[aria-label="سعر السطر 1"]', '50000');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(600);
  const purchases = (await kv(p, 'purchasing.purchases.v1')) || [];
  ok(purchases.length === 1 && purchases[0].total === 500000 && purchases[0].items[0].unitPrice === 50000, 'edit: the same purchase, now 10 × 50,000 = 500,000 (no second one)');
  ok((await kit())?.quantity === 7 && (await kit())?.cost === 50000, `edit: still 7 kits, cost 50,000 (${(await kit())?.quantity} / ${(await kit())?.cost})`);
  ok(await p.getByTestId('purchase-editing').count() === 0, 'edit: the form is back to a new entry');

  // ── 5. The accounts station reads the same numbers ──
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-kpis"]', { timeout: 20000 });
  const kpis = await p.getByTestId('dash-kpis').innerText();
  ok(kpis.includes('200,000'), 'accounts: month net 200,000');
  ok(kpis.includes('20,000') && !kpis.includes('80,000'), 'accounts: month profit 20,000 (sales keep the cost they were sold at)');
  ok(/الكتات المبيوعة\s*[\s\S]*?3/.test(kpis), 'accounts: 3 kits sold (2 + 1 free)');
  await p.goto(B + '/accounts/reports?tab=stock'); await p.waitForSelector('[data-testid="acc-stock"]', { timeout: 20000 });
  ok((await p.getByTestId('acc-stock').innerText()).includes('350,000'), `accounts: stock value 7 × 50,000 = 350,000 (${await p.getByTestId('acc-stock').innerText()})`);

  // ── The printed invoice: the lab's phone hidden by default (Settings: shown / automatic), the
  //    signature titled «منظم الحسابات» ──
  const sale = ((await kv(p, 'station.sales.v1')) || [])[0];
  await p.goto(B + `/station/invoice/${sale.id}`); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  let sheet = await p.locator('#doc-sheet').first().innerText();
  ok(!sheet.includes('07701112233') && !/الهاتف\s*:?\s*\n?\s*—/.test(sheet), 'invoice: the lab\'s phone hidden by default');
  ok(sheet.includes('منظم الحسابات') && !sheet.includes('المدير المفو'), 'invoice: the signature titled «منظم الحسابات»');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), invoicePhone: 'auto' });
  await p.reload(); await p.waitForSelector('#doc-sheet');
  sheet = await p.locator('#doc-sheet').first().innerText();
  ok(sheet.includes('07701112233'), 'invoice: «تلقائي» shows the lab\'s phone when it has one');

  // ── The free kit on the print: its own line (default), a column of its own, or «1 + 1» ──
  const heads = async () => (await p.locator('[data-testid="invoice-lines"] thead th[data-col]').evaluateAll((els) => els.map((e) => e.getAttribute('data-col')))).join(',');
  ok(await p.locator('[data-testid="invoice-lines"] tbody tr').count() === 2 && (await heads()) === 'device,item,qty,price,total', `default: the free kit on a line of its own, the columns as before (${await heads()})`);
  await p.goto(B + '/station/settings#print'); await p.waitForSelector('[data-testid="pref-free-show"]');
  await p.click('[data-testid="pref-free-show"] [data-value="column"]');
  await p.click('[data-testid="col-up-total"]'); await p.click('[data-testid="col-up-total"]'); await p.click('[data-testid="col-up-total"]');
  await p.click('[data-testid="col-up-total"]'); await p.click('[data-testid="col-up-total"]'); await p.click('[data-testid="col-up-total"]');
  await p.uncheck('[data-testid="col-device"]'); await p.waitForTimeout(300);
  const pf = await kv(p, 'station.prefs.v1');
  ok(pf.freeShow === 'column' && pf.invoiceCols.map((c) => c.k).slice(0, 4).join(',') === 'device,item,total,qty' && pf.invoiceCols[0].on === false, 'settings: free as a column, «المجموع» moved up, «الجهاز» hidden');
  await p.goto(B + `/station/invoice/${sale.id}`); await p.waitForSelector('[data-testid="invoice-lines"]', { timeout: 20000 });
  ok((await heads()) === 'item,total,qty,free,price' && await p.locator('[data-testid="invoice-lines"] tbody tr').count() === 1 && (await p.getByTestId('invoice-free').first().innerText()) === '1',
    `the print follows: one line, the free kit in its column, the columns in the chosen order (${await heads()})`);
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeShow: 'plus' });
  await p.reload(); await p.waitForSelector('[data-testid="invoice-lines"]');
  ok((await p.getByTestId('invoice-qty').first().innerText()).includes('1 + 1') && !(await heads()).includes('free'), '«في العدد»: the quantity reads «1 + 1»');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), freeShow: 'line', invoiceCols: undefined });

  // ── A discount typed as an amount on one item: saved as that amount and printed so ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', LAB);
  await p.fill('[data-testid="board-search"]', KIT);
  await p.locator(`[data-testid="board-item"][data-name="${KIT}"]`).first().click();
  const bl = p.locator(`[data-testid="board-line"][data-name="${KIT}"]`).first();
  if (await bl.getByTestId('line-free').count()) await bl.getByTestId('line-free').fill('0');
  await bl.getByTestId('line-disc').fill('7500');
  await p.click('[data-testid="board-save"]'); await p.waitForURL(/\/station\?edit=/, { timeout: 15000 });
  const last = ((await kv(p, 'station.sales.v1')) || []).slice(-1)[0];
  ok(last.net_total === 92500 && last.lines[0].discount_amount === 7500, `amount discount: 100,000 − 7,500 = 92,500 (${last.net_total})`);
  await p.goto(B + `/station/invoice/${last.id}`); await p.waitForSelector('[data-testid="invoice-lines"]', { timeout: 20000 });
  ok((await p.getByTestId('invoice-lines').first().innerText()).includes('7,500'), 'printed: the discount column shows 7,500 (not a percentage)');
  // The discount column as Settings say: both, the percentage, or the price after it.
  for (const [mode, want] of [['both', '7,500 (7.5%)'], ['pct', '7.5%'], ['net', '92,500']]) {
    await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), discShow: mode });
    await p.reload(); await p.waitForSelector('[data-testid="invoice-disc"]', { timeout: 20000 });
    ok((await p.getByTestId('invoice-disc').first().innerText()).trim() === want && (mode !== 'net' || (await p.locator('[data-testid="invoice-lines"] th[data-col="disc"]').first().innerText()).includes('السعر بعد الخصم')), `discount column «${mode}»: ${want}`);
  }
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), discShow: 'auto' });

  // ── The letterhead: the logo on the right as a circle (100px), the company's details on their own on the left ──
  const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  await kvPut(p, 'station.settings.v1', { ...((await kv(p, 'station.settings.v1')) || {}), logo: LOGO, showLogo: true, logoPosition: 'right', logoShape: 'circle', logoSize: 100, infoPosition: 'left' });
  await p.reload(); await p.waitForSelector('[data-testid="doc-header-zones"]', { timeout: 20000 });
  const z = (k) => p.locator(`[data-testid="doc-header-zones"] [data-zone="${k}"]`).first();
  ok(await z('right').locator('[data-testid="doc-logo"]').count() === 1 && (await z('left').innerText()).length > 0 && (await z('right').innerText()).trim() === '', 'letterhead: logo on the right, the company\'s details on their own on the left');
  const lg = p.locator('[data-testid="doc-logo"]').first();
  ok(await lg.getAttribute('data-shape') === 'circle' && Math.round((await lg.boundingBox()).height) >= 98, 'letterhead: the logo as a circle, 100px');
  await kvPut(p, 'station.settings.v1', { ...((await kv(p, 'station.settings.v1')) || {}), infoPosition: 'follow' });
  await p.reload(); await p.waitForSelector('[data-testid="doc-logo"]', { timeout: 20000 });
  ok(await p.getByTestId('doc-header-zones').count() === 0, 'letterhead: «مع الشعار» puts the details beside the logo again');
  // The invoice's number and date in the sheet's top-left corner (to the title row when the left is taken).
  const corner = p.getByTestId('doc-corner').first();
  const cb = await corner.boundingBox(), sb = await p.locator('#doc-sheet').first().boundingBox();
  ok(await corner.getAttribute('data-place') === 'header' && (await corner.innerText()).includes('رقم الفاتورة') && (await corner.innerText()).includes('التاريخ') && cb.x - sb.x < sb.width / 3,
    'invoice: number and date in the top-left corner of the sheet');
  ok(!(await p.locator('#doc-sheet').first().innerText()).split('المختبر:')[1]?.slice(0, 80).includes('رقم الفاتورة'), 'invoice: no longer in the details box');
  await kvPut(p, 'station.settings.v1', { ...((await kv(p, 'station.settings.v1')) || {}), infoPosition: 'left' });
  await p.reload(); await p.waitForSelector('[data-testid="doc-corner"]', { timeout: 20000 });
  ok(await p.getByTestId('doc-corner').first().getAttribute('data-place') === 'title', 'invoice: with the company\'s details on the left, the number and date move to the title row');

  // ── A return of one kit (100,000): every screen takes it off the same way ──
  const one = ((await kv(p, 'station.sales.v1')) || []).find((x) => x.net_total === 100000 && x.status === 'done' && x.lines.length === 1);
  await p.goto(B + `/station/invoice/${one.id}`); await p.click('button:has-text("مرتجع")');
  const rd = p.getByTestId('return-dialog');
  await rd.locator('[data-return-line]').first().getByTestId('return-pick').click();
  await rd.getByRole('button', { name: 'حفظ المرتجع' }).click(); await p.waitForTimeout(600);
  ok(((await kv(p, 'station.returns.v1')) || []).length === 1, 'returned: one kit');
  const NET = '192,500'; // 200,000 + 92,500 − 100,000
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-kpis"]', { timeout: 20000 });
  const k1 = await p.getByTestId('dash-kpis').innerText();
  await p.goto(B + '/accounts/reports?tab=sales'); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  const k2 = await p.locator('#doc-sheet').first().innerText();
  await p.goto(B + '/accounts/reports?tab=stock'); await p.waitForSelector('[data-testid="acc-months"]', { timeout: 20000 });
  const k3 = await p.getByTestId('acc-months').innerText();
  ok(k1.includes(NET) && k2.includes(NET) && k3.includes(NET), `the month's net after the return is ${NET} on the board, the report and the month-by-month table (${[k1.includes(NET), k2.includes(NET), k3.includes(NET)]})`);

  ok(errs.length === 0, `no page errors${errs.length ? `: ${errs.join(' | ')}` : ''}`);
  await b.close();
  done();
})();
