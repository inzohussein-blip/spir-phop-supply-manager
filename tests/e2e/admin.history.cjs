// The admin panel's phase 6 (after spir-lab-manager): «سجل التعديلات» with undo (a field changed
// again keeps its newer value), the automatic backups kept in the panel (taken on their own,
// «نسخة الآن», downloaded), and «ربط المحطات»: a sales station's file brought into the panel once
// (invoices, receipts, the lab's balance) and the panel's price list taken by a sales station.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { B, ok, launch, done, settled } = require('./lib.cjs');
const num = (t) => Number(String(t).replace(/[^\d-]/g, '')) || 0;
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(await p.locator('aside a[href="/history"]').count() === 1 && await p.locator('aside a[href="/stations-link"]').count() === 1, 'side menu: edit history and station link');

  const stamp = Date.now().toString(36);
  const ITEM = `History Kit ${stamp}`, DEV = `Device ${stamp}`, SLAB = `زبون المحطة ${stamp}`;
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(DEV);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('5');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  const edit = async (field, value) => {
    await p.goto(B + '/inventory?q=' + encodeURIComponent(ITEM));
    await p.locator('tr', { hasText: ITEM }).first().getByRole('button', { name: 'تعديل' }).click();
    const dlg = p.getByRole('dialog');
    await dlg.locator(`input[name=${field}]`).fill(value);
    await dlg.getByRole('button', { name: 'حفظ' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  };
  await edit('price', '120000');
  await edit('cost', '70000');

  // ── «سجل التعديلات»: both edits; undo the price ──
  await p.goto(B + '/history?e=item');
  const rows = p.locator(`[data-testid="history-list"] tr[data-history="${ITEM}"]`);
  await rows.first().waitFor({ timeout: 15000 });
  const texts = await rows.allInnerTexts();
  ok(texts.length === 2 && texts.some((t) => t.includes('السعر') && t.includes('120,000')) && texts.some((t) => t.includes('الكلفة') && t.includes('70,000')), 'history: the price edit and the cost edit, old → new');
  await p.locator(`[data-testid="history-list"] tr[data-history="${ITEM}"]`, { hasText: 'السعر' }).getByTestId('undo').click();
  await p.waitForFunction((n) => [...document.querySelectorAll(`[data-testid="history-list"] tr[data-history="${n}"]`)].some((r) => r.textContent.includes('السعر') && !r.querySelector('[data-testid="undo"]')), ITEM, { timeout: 15000 }).catch(() => {});
  await p.goto(B + '/inventory?q=' + encodeURIComponent(ITEM));
  const irow = await p.locator('tr', { hasText: ITEM }).first().innerText();
  ok(irow.includes('100,000') && irow.includes('70,000'), 'undone: the price is back (100,000), the later cost edit stays (70,000)');

  // ── Automatic backups in the panel ──
  await p.goto(B + '/settings'); await p.waitForSelector('[data-testid="snapshots"]');
  // On a new panel the first backup is automatic; on a reused one a backup from the last 24 hours
  // (automatic or «نسخة الآن») means none is due yet — either way the list is never empty.
  const autoN = await p.locator('[data-testid="snapshot-list"] [data-snapshot="auto"]').count();
  const anyN = await p.locator('[data-testid="snapshot-list"] li').count();
  ok(anyN >= 1 && (autoN >= 1 || anyN >= 2), `the panel backs itself up on its own as it is used (${autoN} automatic of ${anyN})`);
  const top = async () => p.locator('[data-testid="snapshot-list"] li').first().getAttribute('data-id').catch(() => null);
  const before = await top();
  await p.click('[data-testid="snapshot-now"]');
  await p.waitForFunction((id) => { const li = document.querySelector('[data-testid="snapshot-list"] li'); return li && li.getAttribute('data-id') !== id && li.getAttribute('data-snapshot') === 'manual'; }, before, { timeout: 30000 }).catch(() => {});
  ok((await top()) !== before && (await p.locator('[data-testid="snapshot-list"] li').first().getAttribute('data-snapshot')) === 'manual', '«نسخة الآن» adds a backup at the top of the list');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-testid="snapshot-list"] li').first().getByRole('link', { name: /تنزيل/ }).click()]);
  const dump = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(dump.app === 'spir-panel-backup' && dump.tables.items.some((i) => i.name === ITEM) && !dump.tables.panel_snapshots, 'a kept backup downloads as the panel\'s backup file (without the backups inside it)');

  // ── A sales station's file into the panel, once ──
  const sale = { id: `s-${stamp}`, sale_no: 7, sale_ref: 'A-7', sale_date: new Date().toISOString().slice(0, 10), lab_id: 'L1', lab_name: SLAB, gross_total: 200000, discount_total: 0, free_value: 0, net_total: 200000, cost_total: 120000,
    status: 'done', notes: null, pay: 'credit', due_date: '2099-01-01', created_at: Date.now(),
    lines: [{ item_id: 'I1', item_name: ITEM, device_name: DEV, device_kind: null, qty: 2, unit_price: 100000, discount_pct: 0, is_free: false, line_gross: 200000, line_discount: 0, line_total: 200000, unit_cost: 60000 }] };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'st-')), 'station.json');
  fs.writeFileSync(file, JSON.stringify({ app: 'spir-supply-station', version: 1, at: Date.now(), keys: [], data: {
    'station.labs.v1': JSON.stringify([{ id: 'L1', name: SLAB, phone: '07705550000', is_active: true, created_at: 1 }]),
    'station.devices.v1': JSON.stringify([{ id: 'D1', name: DEV }]),
    'station.items.v1': JSON.stringify([{ id: 'I1', name: ITEM, deviceId: 'D1', price: 100000, discount_pct: 0, cost: 60000, quantity: 3, unit: 'قطعة', is_active: true }]),
    'station.sales.v1': JSON.stringify([sale]),
    'station.payments.v1': JSON.stringify([{ id: `p-${stamp}`, receipt_no: 1, receipt_ref: 'A-1', lab_id: 'L1', lab_name: SLAB, date: sale.sale_date, amount: 50000, method: 'cash', note: null, sale_id: sale.id, created_at: Date.now() }]),
  } }));
  await p.goto(B + '/stations-link'); await p.setInputFiles('[data-testid="station-file"]', file);
  await p.waitForSelector('[data-testid="station-summary"]');
  ok((await p.getByTestId('station-sales').innerText()) === '1', 'the station\'s file read: 1 invoice');
  await p.click('[data-testid="station-import-save"]'); await p.waitForSelector('[data-testid="station-import-done"]', { timeout: 20000 });
  const d1 = await p.getByTestId('station-import-done').innerText();
  ok(d1.includes('1 زبون') && d1.includes('1 فاتورة') && d1.includes('1 سند قبض') && d1.includes('0 منتج'), `brought in: the lab, the invoice, the receipt (the item was already there) (${d1})`);
  await p.goto(B + '/stations-link'); await p.setInputFiles('[data-testid="station-file"]', file);
  await p.click('[data-testid="station-import-save"]'); await p.waitForSelector('[data-testid="station-import-done"]', { timeout: 20000 });
  const d2 = await p.getByTestId('station-import-done').innerText();
  ok(d2.includes('0 فاتورة') && d2.includes('موجود من قبل'), 'the same file again adds nothing');
  await p.goto(B + '/debts');
  ok(num(await p.locator(`tr[data-lab="${SLAB}"]`).first().getByTestId('debt-balance').innerText()) === 150000, 'the station\'s credit invoice and receipt give the lab its balance (150,000)');

  // ── The panel's price list into a sales station ──
  const res = await p.request.get(B + '/api/price-list');
  const list = await res.json();
  ok(list.app === 'spir-price-list' && list.items.some((i) => i.name === ITEM && i.price === 100000), 'the price list for the stations holds the panel\'s items and prices');
  const pl = path.join(path.dirname(file), 'prices.json'); fs.writeFileSync(pl, JSON.stringify(list));
  const st = settled(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
  st.on('pageerror', (e) => errs.push(`${st.url()} ${e.message.slice(0, 140)}`));
  await st.goto(B + '/station/settings#data'); await st.waitForSelector('[data-testid="price-list-import"]', { timeout: 20000 });
  await st.check('input[aria-label="إضافة المنتجات الجديدة"]');
  await st.setInputFiles('[data-testid="price-list-file"]', pl);
  await st.waitForSelector('[data-testid="price-list-msg"]', { timeout: 15000 });
  ok(/أُضيف [1-9]/.test(await st.getByTestId('price-list-msg').innerText()), 'a sales station takes the list (its items added with no stock)');
  await st.uncheck('input[aria-label="إضافة المنتجات الجديدة"]');
  await st.setInputFiles('[data-testid="price-list-file"]', pl);
  await st.waitForFunction(() => /حُدّث سعر 0 منتج، وأُضيف 0/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
  ok(/حُدّث سعر 0 منتج، وأُضيف 0/.test(await st.getByTestId('price-list-msg').innerText()), 'the same list again changes nothing');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
