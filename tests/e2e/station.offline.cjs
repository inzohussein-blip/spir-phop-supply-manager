// The stations without internet: the offline copy installs, then (network off) a sale is made,
// its invoice opens and becomes a PDF, with the bundled Arabic font.
const { B, ok, launch, done, resetLocal, sellTo, saleLabs } = require('./lib.cjs');
const fs = require('node:fs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  // What the worker answered (shown when the copy is not saved).
  await p.addInitScript(() => { window.__sw = []; navigator.serviceWorker?.addEventListener('message', (e) => { const d = e.data || {}; if (d.status !== 'progress') window.__sw.push(d.status + (d.error ? ': ' + d.error : '')); }); });
  // The first download fails part-way (one page answers 500): it must be retried on its own.
  let failedOnce = false;
  await ctx.route('**/roster/staff', (route) => { if (failedOnce) return route.continue(); failedOnce = true; return route.fulfill({ status: 500, body: 'down' }); });
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' }); await p.reload();
  // Wait until the service worker saved the whole app (local-sw.js → "installed").
  let saved = null;
  for (let i = 0; i < 180 && !saved; i++) {
    await p.waitForTimeout(1000);
    saved = await p.evaluate(async () => {
      const m = await (await caches.open('local-meta')).match('/__local-meta');
      return m ? (await m.json()).build : null;
    });
  }
  const pageBuild = await p.evaluate(() => document.querySelector('meta[name="lab-build"]')?.content);
  ok(!!saved && saved === pageBuild, `offline copy saved for this build (${saved} / ${pageBuild})` + (saved ? '' : ' — worker: ' + JSON.stringify(await p.evaluate(() => window.__sw))));
  if (!saved) throw new Error('no offline copy — the rest of this file needs it');
  const answers = await p.evaluate(() => window.__sw);
  ok(failedOnce && answers[0]?.startsWith('error') && answers.includes('installed'), `a failed download is retried without reopening the page (${answers.join(' → ')})`);
  await ctx.unroute('**/roster/staff');
  const counts = await p.evaluate(async () => {
    const meta = await (await (await caches.open('local-meta')).match('/__local-meta')).json();
    const keys = (await (await caches.open(meta.cache)).keys()).map((r) => new URL(r.url).pathname);
    return { total: keys.length, fonts: keys.filter((k) => /\.woff2?$/.test(k)).length };
  });
  ok(counts.fonts >= 4, `Arabic font files saved offline (${counts.fonts} of ${counts.total} files)`);
  // Open each station once online (as a user would), then cut the network.
  await ctx.setOffline(true);
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 });
  ok(true, 'station opens with the network off');
  await sellTo(p, 'مختبر بدون إنترنت', { free: 1 });
  ok((await saleLabs(p)).includes('مختبر بدون إنترنت'), 'offline: a sale saved (lab and item added offline too)');
  ok((await p.locator('#doc-sheet').innerText()).includes('مختبر بدون إنترنت'), 'offline: the invoice opens');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /تنزيل PDF/ }).click()]);
  ok(fs.readFileSync(await dl.path()).subarray(0, 5).toString('latin1') === '%PDF-', 'offline: the invoice becomes a PDF');
  for (const path of ['/accounts', '/accounts/stats', '/station/letters/new']) {
    const opened = await p.goto(B + path).then(() => p.waitForSelector('main h1', { timeout: 20000 })).then(() => true, () => false);
    ok(opened, `offline: ${path} opens`);
  }
  const font = await p.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "IBM Plex Sans Arabic"', 'مختبر'); });
  ok(font, 'offline: Arabic font loaded');
  await ctx.setOffline(false);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
