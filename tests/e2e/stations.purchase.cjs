// The purchase entry shared by «المشتريات والمخزن» and the sales station's «استلام بضاعة»: the
// supplier, then device · material · quantity · expiry · lot · unit price · total; English digits
// (a quantity typed on an Arabic keyboard reads as 1 2 3); the device kept for the next lines and
// «another material of the same device»; the lines entering the shared stock (new materials created
// under their device); and the stations reading each other: accounts (owed, stock by device), the
// device guide's buy / sell links, and the linked-stations menu.
const { B, ok, launch, done, kv, resetLocal } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const p = await (await b.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const DEV = 'Mindray X1', SUP = 'شركة الرافدين للتجهيز';

  // ── «استلام بضاعة» in the sales station ──
  await p.goto(B + '/station/receive'); await p.waitForSelector('[data-testid="purchase-form"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/station/receive"]').count() >= 1, 'sales station menu: «استلام بضاعة»');
  ok(await p.locator('aside a[href="/store/inventory"]').count() === 0 && await p.locator('aside a[href="/accounts"]').count() === 0, 'the sales station\'s menu has no «المحطات المرتبطة»');
  await p.fill('input[aria-label="اسم المورّد"]', SUP);
  await p.fill('input[aria-label="قسم السطر 1"]', DEV); await p.fill('input[aria-label="منتج السطر 1"]', 'Fit Me Foundation');
  // Typed on an Arabic keyboard: ١٢ and ٢٥٠٠٠ go in as 12 and 25000.
  await p.locator('input[aria-label="عدد السطر 1"]').fill(''); await p.locator('input[aria-label="عدد السطر 1"]').type('١٢');
  await p.locator('input[aria-label="سعر السطر 1"]').type('٢٥٠٠٠');
  ok((await p.inputValue('input[aria-label="عدد السطر 1"]')) === '12' && (await p.inputValue('input[aria-label="سعر السطر 1"]')) === '25000', 'Arabic digits typed become English digits (12, 25000)');
  ok((await p.locator('[data-testid="line-total"]').first().innerText()).includes('300,000'), 'the line total: 12 × 25,000 = 300,000');
  // Another material of the same device: the new line keeps the device.
  await p.click('button[aria-label="منتج أخرى لقسم السطر 1"]');
  ok((await p.inputValue('input[aria-label="قسم السطر 2"]')) === DEV, '«منتج أخرى لنفس القسم»: the new line has the device');
  await p.fill('input[aria-label="منتج السطر 2"]', 'Rom&nd Lip Tint'); await p.locator('input[aria-label="عدد السطر 2"]').fill('3'); await p.fill('input[aria-label="سعر السطر 2"]', '1000');
  await p.fill('input[aria-label="لوت السطر 2"]', 'LOT-77'); await p.fill('input[aria-label="إكسباير السطر 2"]', '2030-06-30');
  // «تثبيت القسم»: a new line from «سطر جديد» starts with the last device too.
  await p.click('[data-testid="purchase-add-row"]');
  ok((await p.inputValue('input[aria-label="قسم السطر 3"]')) === DEV, '«تثبيت القسم»: «سطر جديد» starts with the same device');
  ok((await p.getByTestId('purchase-total').innerText()).includes('303,000'), 'the purchase total: 303,000 (the empty line left out)');
  await p.fill('input[aria-label="رقم فاتورة المورّد"]', 'INV-55');
  ok((await p.inputValue('input[aria-label="سعر بيع السطر 1"]')) === '31250' && await p.getByTestId('line-new').count() === 2, 'new materials: marked «جديدة», the sale price suggested at purchase + 25%');
  await p.click('[data-testid="purchase-save"]');
  await p.waitForSelector('[data-testid="receive-msg"]', { timeout: 10000 });
  ok((await p.getByTestId('receive-msg').innerText()).includes('دخلت 2 منتج'), 'saved: 2 materials entered the shared stock');

  const items = await kv(p, 'station.items.v1'), devices = await kv(p, 'station.devices.v1');
  const dev = devices.find((d) => d.name === DEV);
  const g = items.find((i) => i.name === 'Fit Me Foundation'), u = items.find((i) => i.name === 'Rom&nd Lip Tint');
  ok(dev && g && u && g.deviceId === dev.id && u.deviceId === dev.id && g.quantity === 12 && u.quantity === 3 && g.cost === 25000, 'the new materials were created under their device with stock and cost (12 and 3)');
  ok(g.price === 31250 && u.price === 1250, 'and created with their sale prices (not at cost)');
  ok((await kv(p, 'purchasing.purchases.v1'))[0].supplierRef === 'INV-55', 'the purchase keeps the supplier\'s invoice number');
  const lots = await kv(p, 'station.lots.v1');
  ok(lots.some((l) => l.item_id === u.id && l.lot === 'LOT-77' && l.expiry === '2030-06-30'), 'the lot and expiry went into the batch');
  ok((await kv(p, 'purchasing.suppliers.v1')).some((s) => s.name === SUP), 'the supplier typed was added to the suppliers');

  // ── The purchasing station lists it; the same material again is matched, not doubled ──
  await p.goto(B + '/store'); await p.waitForSelector('[data-testid="purchase-form"]');
  ok((await p.locator('body').innerText()).includes(`${DEV}: Fit Me Foundation × 12`), 'purchasing: the purchase shows its device, then material × quantity');
  await p.fill('input[aria-label="اسم المورّد"]', SUP);
  await p.fill('input[aria-label="قسم السطر 1"]', DEV); await p.fill('input[aria-label="منتج السطر 1"]', 'fit me foundation');
  ok((await p.inputValue('input[aria-label="سعر السطر 1"]')) === '25000', 'a known material of the device brings its cost as the price');
  await p.locator('input[aria-label="عدد السطر 1"]').fill('8');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(800);
  const items2 = await kv(p, 'station.items.v1');
  ok(items2.filter((i) => i.name.toLowerCase() === 'fit me foundation').length === 1 && items2.find((i) => i.name === 'Fit Me Foundation').quantity === 20, 'the same material (any case) is matched: 12 + 8 = 20, not a second item');
  ok(await p.locator('aside a[href="/guide"]').count() >= 1 && await p.locator('aside a[href="/accounts"]').count() >= 1 && await p.locator('aside a[href="/station"]').count() >= 1, 'purchasing menu: «المحطات المرتبطة» (sales, devices, accounts)');
  // One page for purchases, stock and prices: the menu has one entry for it, its stock tab lists the
  // material with its price, and the sales station's «المنتجات والأسعار» opens the same page.
  ok(await p.locator('aside a[href="/store"]').count() === 1 && await p.locator('aside a[href="/store/inventory"]').count() === 0, 'purchasing menu: one «المشتريات والمخزن والأسعار» entry');
  await p.click('[data-testid="view-stock"]');
  ok((await p.locator('[data-testid="stock-list"] tr[data-item="Fit Me Foundation"]').innerText()).includes('20'), 'the stock tab lists the material (20)');
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-entry"]');
  await p.click('[data-testid="entry-kind-purchase"]'); await p.waitForSelector('input[aria-label="اسم المورّد"]');
  await p.click('[data-testid="view-purchases"]');
  ok((await p.getByTestId('purchases-log').innerText()).toLowerCase().includes(`${DEV}: fit me foundation × 8`.toLowerCase()), 'the sales station\'s items page: buying from a supplier and the purchases log too');

  // ── Accounts reads purchasing and the stock ──
  await p.goto(B + '/accounts/stock'); await p.waitForSelector('[data-testid="accounts-stock"]', { timeout: 20000 });
  ok((await p.locator(`[data-testid="acc-owed-list"] tr[data-supplier="${SUP}"]`).innerText()).includes('503,000'), 'accounts: what is owed to the supplier (303,000 + 200,000 unpaid)');
  ok((await p.locator(`[data-testid="acc-devices"] tr[data-device="${DEV}"]`).innerText()).includes('503,000'), 'accounts: the stock\'s value by device (20 × 25,000 + 3 × 1,000)');

  // ── The device guide: buy / sell this device's materials ──
  await p.goto(B + `/store?device=${encodeURIComponent(DEV)}`); await p.waitForSelector('[data-testid="purchase-form"]');
  await p.waitForFunction((d) => document.querySelector('input[aria-label="قسم السطر 1"]')?.value === d, DEV, { timeout: 5000 }).catch(() => {});
  ok((await p.inputValue('input[aria-label="قسم السطر 1"]')) === DEV, '«شراء منتجات لهذا الجهاز»: the purchase starts with the device');
  await p.goto(B + `/station?device=${encodeURIComponent(DEV)}`); await p.waitForSelector('[data-testid="board-search"]', { timeout: 20000 });
  await p.waitForFunction((d) => document.querySelector('[data-testid="board-search"]')?.value === d, DEV, { timeout: 5000 }).catch(() => {});
  ok((await p.inputValue('[data-testid="board-search"]')) === DEV, '«بيع منتجات هذا الجهاز»: the order board shows the device\'s materials');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
