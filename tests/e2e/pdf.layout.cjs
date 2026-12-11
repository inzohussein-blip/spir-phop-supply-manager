// «تنزيل PDF» and «مشاركة واتساب» (one and the same file): the sheet fills its picture from edge to
// edge, on a wide computer screen, a narrow one and a phone. The sheet is centred on screen by its
// margins; copied onto the picture they shifted the drawing and cut one edge off (a blank strip on one
// side). Checked on the receipt voucher's coloured band across the top of the sheet: it must reach
// both edges of the picture.
const { B, ok, launch, done, resetLocal, sellTo } = require('./lib.cjs');
const fs = require('node:fs');

/** The JPEG drawn on the PDF's first page. */
function jpegOf(pdf) {
  const s = pdf.toString('latin1');
  const at = s.indexOf('/DCTDecode');
  const start = s.indexOf('stream', at) + 'stream'.length;
  const from = s[start] === '\r' ? start + 2 : start + 1;
  return pdf.subarray(from, s.indexOf('endstream', from));
}

(async () => {
  const b = await launch();
  for (const w of [1440, 1100, 390]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    await sellTo(p, 'مختبر الحافة');
    await p.goto(B + '/station/receipts'); await p.waitForSelector('[data-testid="receipts-page"]', { timeout: 20000 });
    await p.click('[data-testid="receipt-new"]');
    await p.fill('input[aria-label="المختبر"]', 'مختبر الحافة'); await p.fill('input[aria-label="المبلغ"]', '500,000');
    await p.click('[data-testid="receipt-save"]'); await p.waitForURL(/\/station\/receipt\//, { timeout: 15000 });
    await p.waitForSelector('[data-testid="voucher"]'); await p.waitForTimeout(800);
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
    const img = jpegOf(fs.readFileSync(await dl.path())).toString('base64');
    // The band's colour at both edges of the picture, a few pixels down (the band is the sheet's top border).
    const px = await p.evaluate(async (b64) => {
      const im = new Image(); im.src = 'data:image/jpeg;base64,' + b64; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
      return { w: im.width, left: at(6, 4), right: at(im.width - 7, 4) };
    }, img);
    const coloured = (rgb) => Math.min(...rgb) < 200; // not white: the band
    ok(coloured(px.left) && coloured(px.right), `screen ${w}px: the sheet reaches both edges of the PDF (left ${px.left}, right ${px.right})`);
    ok(errs.length === 0, `screen ${w}px: no page errors` + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
