// The admin panel's phase 5 (after spir-lab-manager): «التحليلات» in charts, «أدوات وحاسبات», Ctrl+K
// finding records (a lab, an invoice by number), and «الاستيراد من Excel» — a CSV of items and a
// real (deflated) .xlsx of labs, previewed then saved, a second time only updating.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const { B, ok, launch, done, settled } = require('./lib.cjs');

// A minimal .xlsx written the way Excel writes it (deflated parts, shared strings).
function makeXlsx(rows) {
  const strings = [], idx = new Map();
  const si = (s) => { if (!idx.has(s)) { idx.set(s, strings.length); strings.push(s); } return idx.get(s); };
  const col = (i) => String.fromCharCode(65 + i);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Labs" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet,
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
  };
  const local = [], central = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), data = zlib.deflateRawSync(raw), nb = Buffer.from(name), crc = zlib.crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    local.push(h, nb, data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, e]);
}

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(await p.locator('aside a[href="/insights"]').count() === 1 && await p.locator('aside a[href="/tools"]').count() === 1 && await p.locator('aside a[href="/import"]').count() === 1, 'side menu: analytics, tools, import from Excel');

  const stamp = Date.now().toString(36);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-'));
  const I1 = `Imported Kit ${stamp}`, I2 = `Imported Calib ${stamp}`, DEV = `Device ${stamp}`, L1 = `مختبر مستورد ${stamp}`, L2 = `مختبر الأمل ${stamp}`;

  // ── Import items from a CSV ──
  const csv = path.join(dir, 'items.csv');
  fs.writeFileSync(csv, `﻿اسم المادة,الجهاز,السعر,الكلفة,الكمية\n${I1},${DEV},"120,000",80000,7\n${I2},${DEV},50000,30000,0\n,${DEV},1,1,1\n`);
  await p.goto(B + '/import'); await p.waitForSelector('[data-testid="importer"]');
  await p.setInputFiles('[data-testid="import-file"]', csv);
  await p.waitForSelector('[data-testid="import-preview"]', { timeout: 15000 });
  ok((await p.getByTestId('import-new').innerText()) === '2' && await p.locator('[data-testid="import-preview"] tr[data-state="bad"]').count() === 1, 'CSV preview: columns matched, 2 new, 1 row with no name');
  await p.click('[data-testid="import-save"]');
  await p.waitForSelector('[data-testid="import-done"]', { timeout: 15000 });
  ok((await p.getByTestId('import-done').innerText()).includes('أُضيف 2'), 'imported: 2 items added');
  await p.goto(B + '/inventory?q=' + encodeURIComponent(I1));
  const irow = await p.locator('tr', { hasText: I1 }).first().innerText();
  ok(/7\s*كت/.test(irow) && irow.includes('120,000') && irow.includes(DEV), 'the item is in the stock with its device, price and quantity (and the link\'s search shows it)');

  // ── Import labs from a real .xlsx; then again with an update ──
  const x1 = path.join(dir, 'labs.xlsx');
  fs.writeFileSync(x1, makeXlsx([['اسم المختبر', 'الهاتف', 'المدينة'], [L1, '07700000001', 'البصرة'], [L2, '07700000002', 'النجف']]));
  await p.goto(B + '/import'); await p.click('[data-testid="import-kind-labs"]');
  await p.setInputFiles('[data-testid="import-file"]', x1);
  await p.waitForSelector('[data-testid="import-preview"]', { timeout: 15000 });
  ok((await p.getByTestId('import-new').innerText()) === '2', '.xlsx preview (deflated, shared strings): 2 new labs');
  await p.click('[data-testid="import-save"]'); await p.waitForSelector('[data-testid="import-done"]', { timeout: 15000 });
  const x2 = path.join(dir, 'labs2.xlsx');
  fs.writeFileSync(x2, makeXlsx([['المختبر', 'الهاتف'], [L1, '07709999999']]));
  await p.setInputFiles('[data-testid="import-file"]', x2);
  await p.waitForSelector('[data-testid="import-preview"]', { timeout: 15000 });
  ok((await p.getByTestId('import-have').innerText()) === '1', 'the same lab again: «موجود»');
  await p.check('input[aria-label="تحديث الموجود"]');
  await p.click('[data-testid="import-save"]'); await p.waitForSelector('[data-testid="import-done"]', { timeout: 15000 });
  ok((await p.getByTestId('import-done').innerText()).includes('حُدّث 1'), 'with «تحديث الموجود»: updated, not doubled');
  await p.goto(B + '/labs');
  const lrows = p.locator('tr', { hasText: L1 });
  ok(await lrows.count() === 1 && (await lrows.first().innerText()).includes('07709999999'), 'the lab once, with its new phone');

  // ── A sale, then «التحليلات» ──
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(L1) }).click();
  await p.fill('[data-testid="pos-item-search"]', I1);
  await p.locator(`[data-testid="pos-item"][data-name="${I1}"]`).getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });
  const saleNo = ((await p.locator('h1').first().innerText()).match(/\d+/) || [])[0];
  await p.goto(B + '/insights'); await p.waitForSelector('[data-testid="insights-tiles"]');
  ok(await p.locator('[data-testid="chart-sales"] svg').count() === 1 && (await p.getByTestId('insights-months').innerText()).includes(new Date().toISOString().slice(0, 7)), 'analytics: the sales chart and the months');

  // ── Ctrl+K finds records ──
  await p.keyboard.press('Control+k');
  await p.waitForSelector('[data-testid="palette"]');
  await p.fill('input[aria-label="بحث سريع"]', `مستورد ${stamp}`);
  await p.waitForSelector('[data-testid="palette"] button[data-hint^="مختبر"]', { timeout: 10000 }).catch(() => {});
  ok((await p.locator('[data-testid="palette"] button[data-hint^="مختبر"]').allInnerTexts()).some((t) => t.includes(L1)), 'Ctrl+K: typing finds the lab');
  await p.fill('input[aria-label="بحث سريع"]', `#${saleNo}`);
  await p.waitForSelector('[data-testid="palette"] button[data-hint="فاتورة"]', { timeout: 10000 }).catch(() => {});
  await p.locator('[data-testid="palette"] button[data-hint="فاتورة"]', { hasText: `#${saleNo}` }).first().click();
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 10000 }).catch(() => {});
  ok(/\/sales\//.test(p.url()), 'Ctrl+K: an invoice number opens the invoice');

  // ── Tools ──
  await p.goto(B + '/tools'); await p.waitForSelector('[data-testid="calc-margin"]');
  ok((await p.getByTestId('margin-pct').innerText()) === '40%', 'margin: cost 60,000, price 100,000 → 40%');
  await p.fill('input[aria-label="نسبة الخصم"]', '25');
  ok((await p.getByTestId('discount-after').innerText()) === '75,000', 'discount: 25% off 100,000 → 75,000');
  ok((await p.getByTestId('vat-with').innerText()) === '115,000' && (await p.getByTestId('reagent-month').innerText()).includes('4.3'), 'tax 15% and reagent use (15 tests a day, 100 a kit → 4.3 kits a month)');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
