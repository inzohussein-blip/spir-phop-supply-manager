// Invoice lines and printing, second round: a discount typed as the price after it, the stock under
// the quantity, a discount cap (warned or refused), selling by the carton; on the print the total in
// words, page numbers, the 80 mm receipt and a rounded total; and the general board's smart alerts.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  let lastDialog = '';
  p.on('dialog', (d) => { lastDialog = d.message(); d.accept(); });
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const LAB = 'مختبر البنود';
  await sellTo(p, LAB);
  const prefs = async (patch) => kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), ...patch });
  const board = async () => {
    await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
    await p.fill('[data-testid="board-lab"]', LAB);
    await p.fill('[data-testid="board-search"]', 'Test Kit'); await p.press('[data-testid="board-search"]', 'Enter');
    return p.locator('[data-testid="board-line"][data-name="Test Kit"]');
  };
  const saveBoard = async () => { await p.click('[data-testid="board-save"]'); await p.waitForTimeout(700); };
  const lastSale = async () => ((await kv(p, 'station.sales.v1')) || []).at(-1);

  // ── «صافي»: the price after the discount, the discount worked out from it ──
  let line = await board();
  ok((await line.getByTestId('line-avail').innerText()).includes('متوفر'), 'the stock shows under the quantity');
  await line.getByTestId('line-qty').fill('2');
  await line.getByTestId('line-dk-net').click();
  await line.getByTestId('line-net').fill('90000');
  ok((await p.getByTestId('board-net').innerText()).includes('180,000'), 'net price 90,000 × 2 = 180,000');
  await saveBoard();
  let s = await lastSale();
  ok(s.net_total === 180000 && s.lines[0].discount_amount === 20000, `saved: a discount of 20,000 (${s.net_total})`);

  // ── A discount cap of 5%: refused, then (warn) asked and saved ──
  await prefs({ maxDiscountPct: 5, discountCapPolicy: 'block' });
  const n0 = ((await kv(p, 'station.sales.v1')) || []).length;
  line = await board();
  await line.getByTestId('line-dk-pct').click(); await line.getByTestId('line-pct').fill('10');
  ok(await line.getByTestId('line-over-cap').count() === 1, 'a 10% discount is flagged over the 5% cap');
  await saveBoard();
  ok(((await kv(p, 'station.sales.v1')) || []).length === n0, 'refused (Settings: منع الحفظ)');
  await prefs({ discountCapPolicy: 'warn' });
  line = await board();
  await line.getByTestId('line-dk-pct').click(); await line.getByTestId('line-pct').fill('10');
  await saveBoard();
  ok(((await kv(p, 'station.sales.v1')) || []).length === n0 + 1 && lastDialog.includes('أعلى من الحد'), 'warned, then saved');
  await prefs({ maxDiscountPct: 0 });

  // ── By the carton: 10 pieces each ──
  await p.goto(B + '/store/inventory'); await p.waitForSelector('[data-testid="item-pack"]');
  await p.locator('tr', { hasText: 'Test Kit' }).getByTestId('item-pack').fill('10');
  await p.locator('tr', { hasText: 'Test Kit' }).getByTestId('item-pack').blur(); await p.waitForTimeout(400);
  ok(((await kv(p, 'station.items.v1')) || []).find((i) => i.name === 'Test Kit').pack === 10, 'the item: 10 pieces a carton');
  line = await board();
  await line.getByTestId('line-pk-carton').click();
  ok((await line.getByTestId('line-qty').inputValue()) === '1' && (await line.getByTestId('line-pieces').innerText()).includes('10'), 'by the carton: 1 carton = 10 pieces');
  await line.getByTestId('line-qty').fill('2');
  await saveBoard();
  s = await lastSale();
  ok(s.lines[0].qty === 20, `saved in pieces: 2 cartons = 20 (${s.lines[0].qty})`);

  // ── Rounding to 1,000, the total in words, page numbers ──
  await prefs({ roundTo: 1000, printWords: true, pageNumbers: true });
  line = await board();
  await line.getByTestId('line-dk-net').click(); await line.getByTestId('line-net').fill('92500');
  ok((await p.getByTestId('board-rounding').innerText()).includes('500') && (await p.getByTestId('board-net').innerText()).includes('92,000'), 'rounded on the board: 92,500 → 92,000');
  await saveBoard();
  s = await lastSale();
  ok(s.net_total === 92000 && s.rounding === 500, `saved rounded: 92,000 (rounding ${s.rounding})`);
  await p.goto(B + `/station/invoice/${s.id}`); await p.waitForSelector('#doc-sheet', { timeout: 20000 });
  ok(await p.getByTestId('invoice-rounding').count() === 1 && (await p.getByTestId('invoice-words').innerText()).includes('فقط اثنان وتسعون ألف دينار عراقي لا غير'), 'printed: the rounding row and the total in words');
  ok(await p.locator('#doc-sheet[data-page-numbers]').count() === 1, 'printed with page numbers');
  await prefs({ roundTo: 0, printWords: false, pageNumbers: false });

  // ── The 80 mm receipt ──
  await board();
  await p.getByTestId('paper-80mm').click();
  ok(await p.getByTestId('doc-receipt').count() === 1 && await p.locator('.doc-sheet').count() === 0, 'the receipt replaces the sheet');

  // ── Smart alerts: a lab gone quiet, an item sold under its cost again and again ──
  const today = await p.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const back = (n) => { const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
  const base = (await kv(p, 'station.sales.v1'))[0];
  const old = [100, 90, 80].map((n, i) => ({ ...base, id: `old-${i}`, sale_no: 9000 + i, sale_ref: String(9000 + i), lab_id: 'quiet-lab', lab_name: 'مختبر هادئ', sale_date: back(n), created_at: Date.now() - n * 864e5 }));
  const cheap = [1, 2, 3].map((n, i) => ({ ...base, id: `cheap-${i}`, sale_no: 9100 + i, sale_ref: String(9100 + i), sale_date: back(n), created_at: Date.now() - n * 864e5,
    lines: [{ ...base.lines[0], qty: 1, unit_price: 50000, line_gross: 50000, line_discount: 0, line_total: 50000, unit_cost: 60000, is_free: false }] }));
  await kvPut(p, 'station.sales.v1', [...(await kv(p, 'station.sales.v1')), ...old, ...cheap]);
  await kvPut(p, 'station.labs.v1', [...(await kv(p, 'station.labs.v1')), { id: 'quiet-lab', name: 'مختبر هادئ', is_active: true, created_at: Date.now() }]);
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-attention"]', { timeout: 20000 });
  const att = await p.getByTestId('dash-attention').innerText();
  ok(att.includes('توقف عن الشراء: مختبر هادئ') && att.includes('تُباع تحت الكلفة كثيراً: Test Kit'), 'the board: «توقف عن الشراء» and «تُباع تحت الكلفة كثيراً»');

  ok(errs.length === 0, `no page errors${errs.length ? `: ${errs.join(' | ')}` : ''}`);
  await b.close();
  done();
})();
