// The sales station (محطة البيع), on the device only: a lab and an item linked to a new device,
// a direct sale on the order board with a free item, the invoice (totals, PDF, WhatsApp), editing
// the saved invoice, the stock going down and back up (cancel, trash, restore), the invoices list,
// the stock page and the devices page.
const { B, ok, launch, done, kv, kvPut, stockEntry, resetLocal, boardSale } = require('./lib.cjs');
const fs = require('node:fs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // ── Labs directory ──
  await p.goto(B + '/station/labs'); await p.waitForSelector('button:has-text("إضافة زبون")', { timeout: 20000 });
  await p.click('button:has-text("إضافة زبون")');
  let d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill('زبون الاختبار');
  await d.locator('input[name=owner_name]').fill('د. علي');
  await d.locator('input[name=phone]').fill('07701112233');
  await d.locator('input[name=city]').fill('بغداد');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: 'زبون الاختبار' }).waitFor();
  await p.click('button:has-text("إضافة زبون")');
  d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill('زبون موقوف');
  await d.locator('select[name=is_active]').selectOption('0');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: 'زبون موقوف' }).waitFor();
  const labs = await kv(p, 'station.labs.v1');
  ok(labs.length === 2 && labs.filter((l) => l.is_active).length === 1, 'labs saved on the device, one active and one not');
  ok((await p.locator('body').innerText()).includes('الزبائن الفعّالة'), 'labs page counts the active labs');

  // ── Items & prices entry matrix ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-entry"]');
  await stockEntry(p, [{ device: 'المكياج', name: 'Fit Me Foundation', qty: 10, cost: 60000, sale: 100000 }], { kind: 'opening' });
  // The discount and the note belong to the item, not to the entry: set in its edit window.
  const row = p.locator('[data-testid="stock-list"] tr', { hasText: 'Fit Me Foundation' });
  await row.waitFor();
  await row.getByRole('button', { name: 'تعديل' }).click();
  const ed = p.getByRole('dialog');
  await ed.locator('input[name=discount_pct]').fill('10'); await ed.locator('input[name=notes]').fill('يحفظ بعيداً عن الشمس');
  await ed.getByRole('button', { name: 'حفظ' }).click(); await p.waitForTimeout(400);
  const rowText = await row.innerText();
  ok(/90,000/.test(rowText) && rowText.includes('المكياج') && rowText.includes('يحفظ بعيداً عن الشمس'), 'item row: price after discount, its device and the note');
  ok((await kv(p, 'station.devices.v1')).some((x) => x.name === 'المكياج'), 'a new device name creates the device');

  // ── Direct sale on the order board: 2 paid + 1 free ──
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.click('[data-testid="board-save"]'); await p.waitForTimeout(300);
  ok(((await kv(p, 'station.sales.v1')) || []).length === 0 && (await p.locator('body').innerText()).includes('أدخل اسم الزبون'), 'saving waits for a lab');
  await p.fill('[data-testid="board-lab"]', 'زبون الا');
  await p.locator('button', { hasText: 'زبون الاختبار' }).first().click();
  ok(await p.inputValue('[data-testid="board-lab"]') === 'زبون الاختبار' && (await p.locator('body').innerText()).includes('زبون مسجّل'), 'the lab name suggests the saved lab');
  await p.locator('[data-testid="board-item"][data-name="Fit Me Foundation"]').click();
  const line = p.locator('[data-testid="board-line"][data-name="Fit Me Foundation"]');
  await line.getByTestId('line-qty').fill('2');
  await require('./lib.cjs').fillFree(line, 1);
  ok((await p.getByTestId('board-net').innerText()).replace(/\s+/g, ' ').trim() === '180,000 د.ع', 'net = 2 × 100,000 − 10%; the free kit adds nothing');
  ok((await p.getByTestId('board-unsaved').count()) === 1, 'unsaved badge while the invoice is not saved');
  ok((await p.getByTestId('board-preview').innerText()).includes('مجاني FREE'), 'the printable invoice follows the board');
  await p.keyboard.press('Control+s');
  await p.waitForURL(/\/station\?edit=/);
  ok((await p.getByTestId('board-unsaved').count()) === 0, 'Ctrl+S saves (the badge goes)');
  await p.click('a:has-text("PDF وواتساب")'); await p.waitForURL(/\/station\/invoice\//);
  const sheet = await p.locator('#doc-sheet').innerText();
  ok(sheet.includes('زبون الاختبار') && sheet.includes('مجاني FREE'), 'invoice: the lab and the free badge');
  ok(sheet.includes('180,000') && sheet.includes('20,000') && sheet.includes('100,000'), 'invoice: net, discount and the free value');
  const sale = (await kv(p, 'station.sales.v1'))[0];
  ok(sale.sale_no === 1001 && sale.net_total === 180000 && sale.free_value === 100000 && sale.cost_total === 180000, `sale saved: no. ${sale.sale_no}, cost counts the free kit`);

  // ── PDF and WhatsApp ──
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  const pdf = fs.readFileSync(await dl.path());
  ok(pdf.subarray(0, 8).toString('latin1').startsWith('%PDF-1.4') && pdf.length > 20000, `invoice → a real PDF file (${Math.round(pdf.length / 1024)} KB)`);
  let opened = '';
  await ctx.route('https://wa.me/**', (r) => { opened = r.request().url(); return r.fulfill({ status: 200, body: 'wa' }); });
  const [dl2, popup] = await Promise.all([p.waitForEvent('download'), ctx.waitForEvent('page'), p.getByTestId('share-whatsapp').click()]);
  await popup.waitForLoadState();
  ok(dl2.suggestedFilename().endsWith('.pdf') && /^https:\/\/wa\.me\/9647701112233\?text=/.test(opened), 'WhatsApp (desktop): the PDF downloads and the lab\'s chat opens');
  // Windows with the share window (WhatsApp's app there garbles an Arabic file name): the file goes in Latin letters.
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0' });
    window.__shared = '';
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared = d.files[0].name; };
  });
  await p.getByTestId('share-whatsapp').click();
  await p.waitForFunction(() => window.__shared, null, { timeout: 20000 });
  const winName = await p.evaluate(() => window.__shared);
  ok(/^mkhtbr-alakhtbar-[\x20-\x7e]*\.pdf$/.test(winName), `WhatsApp on Windows: the PDF's name in Latin letters (${winName})`);
  await popup.close();

  // ── Stock ──
  ok((await kv(p, 'station.items.v1'))[0].quantity === 7, 'stock went down by 3 (the free kit included)');
  const moves = await kv(p, 'station.moves.v1');
  ok(moves.some((m) => m.kind === 'free' && m.qty === -1) && moves.some((m) => m.kind === 'sale' && m.qty === -2), 'stock movements: sale and free');
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-entry"]');
  await p.locator('tr', { hasText: 'Fit Me Foundation' }).getByRole('button', { name: 'إدخال كمية' }).click();
  d = p.getByRole('dialog');
  await d.locator('input[name=qty]').fill('5');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.waitForTimeout(400);
  ok((await kv(p, 'station.items.v1'))[0].quantity === 12, 'a stock entry adds to the balance');

  // Selling more than the stock is refused.
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'زبون الاختبار');
  await p.locator('[data-testid="board-item"][data-name="Fit Me Foundation"]').click();
  await p.locator('[data-testid="board-line"][data-name="Fit Me Foundation"]').getByTestId('line-qty').fill('99');
  await p.click('[data-testid="board-save"]'); await p.waitForTimeout(400);
  ok((await kv(p, 'station.sales.v1')).length === 1 && (await p.locator('[data-testid="board-line"]').innerText()).includes('المتوفر في المخزن 12'), 'more than the stock cannot be saved');

  // ── Edit the saved invoice: the stock moves by the difference only ──
  await p.click('[data-testid="board-new"]');
  const first = (await kv(p, 'station.sales.v1'))[0];
  await p.goto(B + '/station?edit=' + first.id); await p.waitForSelector('[data-testid="board-line"]');
  ok((await p.inputValue('[data-testid="board-lab"]')) === 'زبون الاختبار' && (await p.getByTestId('line-qty').inputValue()) === '2' && (await p.getByTestId('line-free').inputValue()) === '1', 'editing loads the saved invoice (paid 2, free 1)');
  await p.getByTestId('line-qty').fill('4');
  await p.click('[data-testid="board-save"]'); await p.waitForTimeout(500);
  const edited = (await kv(p, 'station.sales.v1'))[0];
  ok(edited.sale_no === 1001 && edited.net_total === 360000 && edited.edited_at, 'the same invoice is updated (4 × 90,000)');
  ok((await kv(p, 'station.items.v1'))[0].quantity === 10, 'the stock moved by the difference (12 − 2)');

  // ── Invoices list, cancel ──
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="sales-list"] td:has-text("1001")');
  ok((await p.locator('body').innerText()).includes('360,000'), 'invoices list totals the valid invoices');
  await p.locator('tr', { hasText: '1001' }).getByRole('link', { name: /PDF/ }).click(); await p.waitForURL(/\/station\/invoice\//);
  await p.getByRole('button', { name: /إلغاء الفاتورة/ }).click(); await p.waitForTimeout(500);
  ok((await kv(p, 'station.sales.v1'))[0].status === 'cancelled', 'invoice cancelled');
  ok((await kv(p, 'station.items.v1'))[0].quantity === 15, 'cancelling returns its 5 kits to the stock');
  ok((await p.locator('#doc-sheet').innerText()).includes('ملغاة'), 'the invoice shows it is cancelled');

  // ── Trash: delete → restore ──
  await boardSaleFresh();
  async function boardSaleFresh() {
    await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
    await boardSale(p, 'زبون الاختبار', [{ item: 'Fit Me Foundation', qty: 3 }]);
  }
  ok((await kv(p, 'station.items.v1'))[0].quantity === 12, 'a new invoice of 3 kits');
  await p.goto(B + '/station/sales'); await p.waitForSelector('[data-testid="sales-list"] td:has-text("1002")');
  await p.locator('tr', { hasText: '1002' }).locator('input[type=checkbox]').check();
  await p.click('[data-testid="sales-delete-selected"]'); await p.waitForTimeout(500);
  ok((await kv(p, 'station.sales.v1')).length === 1 && (await kv(p, 'station.trash.v1')).length === 1, 'deleted to the trash');
  ok((await kv(p, 'station.items.v1'))[0].quantity === 15, 'its kits went back to the stock');
  await p.goto(B + '/station/trash'); await p.waitForSelector('[data-testid="trash-list"] li');
  await p.locator('[data-testid="trash-list"] li').getByRole('button', { name: 'استرجاع' }).click(); await p.waitForTimeout(500);
  ok((await kv(p, 'station.sales.v1')).length === 2 && (await kv(p, 'station.trash.v1')).length === 0 && (await kv(p, 'station.items.v1'))[0].quantity === 12, 'restored: back in the list, the stock taken again');

  // ── Stock page: minimum, receiving, movements ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="stock-list"] tr[data-item="Fit Me Foundation"]');
  const srow = p.locator('tr[data-item="Fit Me Foundation"]');
  await srow.locator('input[aria-label^="الحد الأدنى"]').fill('20'); await srow.locator('input[aria-label^="الحد الأدنى"]').blur(); await p.waitForTimeout(300);
  ok((await srow.innerText()).includes('نقص'), 'below its minimum → shortage');
  await srow.locator('input[aria-label^="استلام"]').fill('10'); await srow.locator('input[aria-label^="استلام"]').press('Enter'); await p.waitForTimeout(400);
  await p.click('[data-testid="stock-moves-toggle"]');
  ok((await kv(p, 'station.items.v1'))[0].quantity === 22 && (await p.getByTestId('stock-moves').innerText()).includes('+10'), 'receiving adds to the balance and the movement log');
  // «إدخال مخزني»: a known material gets the count added; a second line of the same device («منتج
  // أخرى لنفس القسم») creates a new material with its prices.
  const e = p.getByTestId('item-entry');
  await p.click('[data-testid="entry-kind-opening"]');
  await e.locator('input[aria-label="قسم السطر 1"]').fill('المكياج');
  await e.locator('input[aria-label="منتج السطر 1"]').fill('Fit Me Foundation');
  await e.locator('input[aria-label="عدد السطر 1"]').fill('3');
  await e.locator('button[aria-label="منتج أخرى لقسم السطر 1"]').click();
  ok((await e.locator('input[aria-label="قسم السطر 2"]').inputValue()) === 'المكياج', 'the second line keeps the device');
  await e.locator('input[aria-label="منتج السطر 2"]').fill('ALT Kit');
  await e.locator('input[aria-label="عدد السطر 2"]').fill('4');
  ok((await e.getByTestId('line-known').first().innerText()).includes('الرصيد') && await e.getByTestId('line-new').count() === 1, 'a known material shows its balance, cost and price; the new one is marked');
  ok((await e.locator('input[aria-label="سعر بيع السطر 1"]').inputValue()) === '100000', 'the known material\'s sale price starts as the one in use');
  await e.locator('input[aria-label="سعر السطر 2"]').fill('5000');
  ok((await e.locator('input[aria-label="سعر بيع السطر 2"]').inputValue()) === '6250', 'a new material\'s sale price suggested: purchase + 25% (Settings)');
  await e.locator('input[aria-label="سعر بيع السطر 2"]').fill('9000');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(400);
  const its = await kv(p, 'station.items.v1');
  const glu = its.find((x) => x.name === 'Fit Me Foundation'), alt = its.find((x) => x.name === 'ALT Kit');
  ok(glu.quantity === 25 && alt && alt.quantity === 4 && alt.price === 9000 && alt.cost === 5000 && alt.deviceId === glu.deviceId, 'entry: 3 more of the known kit, and a new kit of the same device with its prices');
  ok((await p.locator('[data-testid="stock-list"] tr[data-item="ALT Kit"]').innerText()).includes('9,000'), 'one list: the stock with its prices');

  // A sale price changed in the entry is marked, and confirmed in one summary before it is saved.
  await e.locator('input[aria-label="قسم السطر 1"]').fill('المكياج');
  await e.locator('input[aria-label="منتج السطر 1"]').fill('ALT Kit');
  await e.locator('input[aria-label="عدد السطر 1"]').fill('0');
  await e.locator('input[aria-label="سعر بيع السطر 1"]').fill('9500');
  ok((await e.getByTestId('line-change').innerText()).includes('9,000') && (await e.getByTestId('line-change').innerText()).includes('9,500'), 'the change is marked on the line (9,000 → 9,500)');
  const asked = [];
  const onAsk = (dl) => asked.push(dl.message());
  p.on('dialog', onAsk);
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(400);
  p.off('dialog', onAsk);
  ok(asked.some((m) => m.includes('تغيير أسعار البيع') && m.includes('ALT Kit')) && (await kv(p, 'station.items.v1')).find((x) => x.name === 'ALT Kit').price === 9500, 'confirmed in the summary: the price is 9,500, nothing else moved');
  // Below the purchase price: refused when Settings say so.
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), belowCostPolicy: 'block' });
  await p.reload(); await p.waitForSelector('[data-testid="purchase-form"]');
  await p.click('[data-testid="entry-kind-opening"]');
  await e.locator('input[aria-label="قسم السطر 1"]').fill('المكياج');
  await e.locator('input[aria-label="منتج السطر 1"]').fill('Cheap Kit');
  await e.locator('input[aria-label="سعر السطر 1"]').fill('10000'); await e.locator('input[aria-label="سعر بيع السطر 1"]').fill('9000');
  ok(await e.getByTestId('line-below').count() === 1, 'a sale price below the purchase price is marked');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(300);
  ok((await e.getByRole('alert').innerText()).includes('أقل من سعر الشراء') && !(await kv(p, 'station.items.v1')).some((x) => x.name === 'Cheap Kit'), 'and refused (Settings: «منع الحفظ»)');
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), belowCostPolicy: 'warn' });

  // ── Devices ──
  await p.goto(B + '/station/devices'); await p.waitForSelector('text=المكياج');
  await p.locator('tr', { hasText: 'المكياج' }).getByRole('button', { name: 'تعديل' }).click();
  d = p.getByRole('dialog');
  await d.locator('input[name=kind]').fill('Chemistry');
  await d.getByRole('button', { name: 'حفظ' }).click(); await p.waitForTimeout(300);
  ok((await kv(p, 'station.devices.v1'))[0].kind === 'Chemistry', 'a device gets its type');

  // ── Stocktake: per device, each material with sold · free · remaining · counted · sale price ──
  await p.goto(B + '/store/stocktake'); await p.waitForSelector('[data-testid="count-list"] tr[data-item="Fit Me Foundation"]');
  const head = await p.locator('[data-testid="count-list"] thead').innerText();
  ok(['القسم', 'المنتج', 'ما تم بيعه', 'ما أُعطي مجاناً', 'المتبقي', 'العدد الفعلي بالمخزن', 'سعر البيع'].every((h, i, a) => head.indexOf(h) >= 0 && (i === 0 || head.indexOf(h) > head.indexOf(a[i - 1]))), 'stocktake columns: device · material · sold · free · remaining · counted · sale price');
  const gk = p.locator('[data-testid="count-list"] tr[data-item="Fit Me Foundation"]').first();
  const soldN = Number(await gk.getByTestId('count-sold').innerText()), freeN = Number(await gk.getByTestId('count-free').innerText());
  const done_ = (await kv(p, 'station.sales.v1')).filter((x) => x.status === 'done').flatMap((x) => x.lines).filter((l) => l.item_name === 'Fit Me Foundation');
  const expSold = done_.filter((l) => !l.is_free).reduce((a, l) => a + l.qty, 0), expFree = done_.filter((l) => l.is_free).reduce((a, l) => a + l.qty, 0);
  ok(soldN === expSold && freeN === expFree && soldN > 0, `sold ${soldN} and given free ${freeN} (the done invoices; a cancelled one left out)`);
  ok((await p.getByTestId('count-device').first().innerText()).includes('المكياج'), 'the materials grouped under their device');
  await p.click('[data-testid="count-extras-toggle"]'); await p.locator('[data-testid="count-extras"] input[aria-label="تاريخ البيع ولمن"]').check();
  ok((await gk.getByTestId('count-sales').innerText()).includes('زبون الاختبار'), 'an extra column from the settings: the sales (date and to whom)');
  ok((await kv(p, 'station.prefs.v1')).countSaleDetails === true, 'and it is kept in the settings');

  // ── Privacy: «المنتجات والأسعار» hidden from the sales station unless the purchasing station shows it ──
  await p.goto(B + '/station/items'); await p.waitForSelector('[data-testid="items-hidden"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/station/items"]').count() === 0 && await p.getByTestId('item-entry').count() === 0 && (await p.locator('aside').first().innerText()).includes('الأقسام والعروض'),
    'default: no «المنتجات والأسعار» in the sales station (the window keeps its devices and special prices)');
  await p.goto(B + '/store/settings#privacy'); await p.waitForSelector('[data-testid="pref-station-items"]');
  await p.check('[data-testid="pref-station-items"]'); await p.waitForTimeout(300);
  await p.goto(B + '/station/items'); await p.waitForSelector('[data-testid="item-entry"]', { timeout: 20000 });
  ok(await p.locator('aside a[href="/station/items"]').count() === 1 && await p.getByTestId('items-hidden').count() === 0, 'shown from the purchasing station\'s settings: back in the sales station');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
