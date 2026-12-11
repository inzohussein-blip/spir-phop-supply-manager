// The printed and PDF page is the paper chosen: A4, A5, or one 80 mm receipt as long as its content;
// a document without a paper of its own (a statement) prints on A4 — never the printer's Letter.
const fs = require('node:fs');
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo, tmp } = require('./lib.cjs');
// Page sizes of a PDF, in points (rounded).
const sizes = (buf) => [...buf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [Math.round(+m[1]), Math.round(+m[2])]);
const near = (a, b) => Math.abs(a - b) <= 3;
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ acceptDownloads: true });
  const p = await ctx.newPage();
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الورق');
  const sale = (await kv(p, 'station.sales.v1'))[0];
  for (const [paper, w, h] of [['A4', 595, 842], ['A5', 420, 595], ['80mm', 227, 0]]) {
    await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), defaultPaper: paper });
    await p.goto(B + '/station/invoice/' + sale.id); await p.waitForSelector('#doc-sheet'); await p.waitForTimeout(800);
    const printed = sizes(await p.pdf({ preferCSSPageSize: true, printBackground: true }));
    ok(printed.length === 1 && near(printed[0][0], w) && (h ? near(printed[0][1], h) : printed[0][1] > 150 && printed[0][1] < 842),
      `printed on ${paper}: one page (${printed.map((s) => s.join('×')).join(', ')} pt)`);
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.locator('button:has-text("PDF")').first().click()]);
    const file = tmp(`paper-${paper}.pdf`); await d.saveAs(file);
    const made = sizes(fs.readFileSync(file));
    ok(made.length === 1 && near(made[0][0], w) && (h ? near(made[0][1], h) : made[0][1] > 150 && made[0][1] < 842),
      `PDF file on ${paper}: one page (${made.map((s) => s.join('×')).join(', ')} pt)`);
  }
  // The sales board («البيع المباشر») prints its invoice on one page (nothing above it on paper), at any width.
  await kvPut(p, 'station.prefs.v1', { ...((await kv(p, 'station.prefs.v1')) || {}), defaultPaper: 'A4' });
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await p.fill('[data-testid="board-lab"]', 'مختبر الورق');
  await p.locator('[data-testid="board-item"][data-name="Test Kit"]').first().click(); await p.waitForTimeout(600);
  for (const w of [1440, 800, 390]) {
    await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(300);
    const bd = sizes(await p.pdf({ preferCSSPageSize: true, printBackground: true }));
    ok(bd.length === 1 && near(bd[0][0], 595) && near(bd[0][1], 842), `the sales board prints one A4 page at ${w}px (${bd.length} pages)`);
  }
  await p.setViewportSize({ width: 1280, height: 720 });

  // «الطباعة في صفحة واحدة»: an invoice a little too long for the page is drawn smaller, on one page;
  // switched off it goes onto two. The columns' renamed titles print.
  const many = Array.from({ length: 22 }, (_, i) => ({ ...sale.lines[0], item_name: `Kit ${i + 1}`, note: null }));
  await kvPut(p, 'station.sales.v1', (await kv(p, 'station.sales.v1')).map((x) => (x.id === sale.id ? { ...x, lines: many } : x)));
  const base = (await kv(p, 'station.prefs.v1')) || {};
  const cols = [{ k: 'device', on: true, t: 'اسم الجهاز' }, { k: 'item', on: true, t: 'اسم المادة' }];
  await kvPut(p, 'station.prefs.v1', { ...base, defaultPaper: 'A4', fitPage: false, invoiceCols: cols });
  await p.goto(B + '/station/invoice/' + sale.id); await p.waitForSelector('#doc-sheet'); await p.waitForTimeout(800);
  const heads = await p.locator('#doc-sheet thead th').allInnerTexts();
  ok(heads.includes('اسم الجهاز') && heads.includes('اسم المادة') && heads.includes('العدد'), `renamed columns print with their new titles (${heads.join(' · ')})`);
  const over = await p.evaluate(() => { const el = document.querySelector('#doc-sheet'); el.style.minHeight = '0'; const h = el.offsetHeight; el.style.minHeight = ''; return h; });
  const two = sizes(await p.pdf({ preferCSSPageSize: true, printBackground: true }));
  await kvPut(p, 'station.prefs.v1', { ...base, defaultPaper: 'A4', fitPage: true, printSafeMm: 5, invoiceCols: cols });
  await p.reload(); await p.waitForSelector('#doc-sheet'); await p.waitForTimeout(800);
  await p.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const fit = await p.evaluate(() => getComputedStyle(document.querySelector('#doc-sheet')).getPropertyValue('--fit'));
  const one = sizes(await p.pdf({ preferCSSPageSize: true, printBackground: true }));
  ok(two.length === 2 && one.length === 1 && Number(fit) < 1 && Number(fit) >= 0.6, `a sheet ${Math.round(over)}px tall: 2 pages without the option, 1 page with it (drawn at ${fit})`);
  await kvPut(p, 'station.sales.v1', (await kv(p, 'station.sales.v1')).map((x) => (x.id === sale.id ? { ...x, lines: sale.lines } : x)));
  await kvPut(p, 'station.prefs.v1', base);

  // A statement sets no paper of its own: A4, one page.
  await p.goto(B + `/station/statement/${sale.lab_id}`); await p.waitForSelector('#doc-sheet');
  const st = sizes(await p.pdf({ preferCSSPageSize: true, printBackground: true }));
  ok(st.length === 1 && near(st[0][0], 595) && near(st[0][1], 842), `a statement prints on A4, one page (${st.map((s) => s.join('×')).join(', ')} pt)`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
