// The offline copy is a must on the first online visit, whatever page it is: opening only the admin
// panel's sign-in saves the stations' copy with nothing pressed; a first download that keeps failing is
// retried beyond the usual few tries; and the panel's own worker (/sw.js) never wipes that copy.
// What the page shows meanwhile: a card waiting for the next try, one bar over the whole copy (its
// pages, then the files they need) that ends at 100% only when everything is saved, and — for an update
// of a saved copy — a small chip with its percentage.
const { B, ok, launch, done } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  const saved = () => p.evaluate(async () => {
    const m = await (await caches.open('local-meta')).match('/__local-meta');
    if (!m) return null;
    const meta = await m.json();
    return (await caches.has(meta.cache)) ? meta.build : null;
  });
  // The first four downloads fail part-way (more than the three quick retries): it must still finish.
  let fails = 0;
  await ctx.route('**/roster/staff', (route) => (fails >= 4 ? route.continue() : (fails++, route.fulfill({ status: 500, body: 'down' }))));
  // Shorter waits between tries for the test (the page's own timers): 15 s / 60 s / 5 min → 1 s.
  await p.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms >= 15000 && ms <= 300000 ? 1000 : ms, ...a); });
  // Every indicator the page showed (kind, percentage, text), as it changed.
  await ctx.addInitScript(() => {
    window.__ui = [];
    const seen = () => {
      for (const el of document.querySelectorAll('[data-testid^="offline-"]')) {
        const e = { id: el.dataset.testid, kind: el.dataset.kind || '', pct: Number(el.dataset.pct || -1), text: el.textContent };
        const last = window.__ui[window.__ui.length - 1];
        if (!last || last.id !== e.id || last.pct !== e.pct || last.text !== e.text) window.__ui.push(e);
      }
    };
    new MutationObserver(seen).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await p.goto(B + '/login');
  let build = null;
  for (let i = 0; i < 240 && !build; i++) { await p.waitForTimeout(1000); build = await saved(); }
  const pageBuild = await p.evaluate(() => document.querySelector('meta[name="lab-build"]')?.content);
  ok(!!build && build === pageBuild, `opening only the panel's sign-in saved the stations' copy (${build} / ${pageBuild})`);
  ok(fails >= 4, `the first copy kept being retried until it finished (${fails} failed tries)`);
  await ctx.unroute('**/roster/staff');
  await p.waitForTimeout(500);
  const ui = await p.evaluate(() => window.__ui);
  ok(ui.some((e) => e.id === 'offline-waiting' && e.text.includes('ستُعاد المحاولة')), 'a failed try shows the waiting card with the next try');
  const bars = ui.filter((e) => e.id === 'offline-progress' && e.kind === 'first');
  const pcts = bars.map((e) => e.pct);
  ok(bars.some((e) => e.text.includes('الصفحات')) && bars.some((e) => e.text.includes('ملفات التطبيق')), 'the bar counts the pages, then the files they need');
  ok(pcts.length > 2 && Math.max(...pcts) === 100 && bars.filter((e) => e.text.includes('الصفحات')).every((e) => e.pct < 100), `the bar reaches 100% only with the files saved (${[...new Set(pcts)].join(' ')})`);
  ok(ui.some((e) => e.id === 'offline-installed'), '«جاهز للعمل بدون إنترنت» at the end');

  // The panel's worker installed and active at "/" — the stations' copy is still there. Asked from a
  // page that is not a station or the panel (nothing there could download the copy again and hide a wipe).
  const q = await ctx.newPage();
  await q.goto(B + '/manifest.webmanifest');
  const after = await q.evaluate(async () => {
    const r = await navigator.serviceWorker.register('/sw.js');
    for (let i = 0; i < 50 && !r.active; i++) await new Promise((res) => setTimeout(res, 200));
    await new Promise((res) => setTimeout(res, 1500)); // its activate step done
    return { active: !!r.active, keys: await caches.keys() };
  });
  await q.close();
  ok(after.active && after.keys.includes('local-app-' + build) && after.keys.includes('local-meta'), "the panel's worker leaves the stations' offline copy in place (" + after.keys.join(', ') + ')');

  // And it works: the network off, a station opens from it.
  await ctx.setOffline(true);
  const opened = await p.goto(B + '/station').then(() => p.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 })).then(() => true, () => false);
  ok(opened, 'with the network off, the station opens from the copy saved through the panel');
  // An app installed when its start address was the root "/" (the old manifest) opens there: offline it
  // reaches the copy (/welcome), never the browser's «أنت غير متصل» page. The same for the panel's addresses.
  for (const path of ['/', '/login', '/sales']) {
    const q = await ctx.newPage();
    const got = await q.goto(B + path, { timeout: 20000 }).then(() => q.waitForSelector('[data-testid="install-app"]', { timeout: 20000 })).then(() => new URL(q.url()).pathname, (e) => 'browser offline page: ' + e.message.split('\n')[0].slice(0, 60));
    ok(got === '/welcome', `offline, ${path} opens the offline copy's welcome page (${got})`);
    await q.close();
  }
  await ctx.setOffline(false);

  // An update of the saved copy: a small chip with its percentage (not the first-copy card).
  await p.evaluate(async () => {
    const c = await caches.open('local-meta'); const m = await (await c.match('/__local-meta')).json();
    await c.put('/__local-meta', new Response(JSON.stringify({ ...m, build: 'an-older-build', checkedAt: 0 }), { headers: { 'content-type': 'application/json' } }));
    try { localStorage.removeItem('local.siteBuild'); } catch { /* none */ }
  });
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 });
  let back = null;
  for (let i = 0; i < 180 && back !== build; i++) { await p.waitForTimeout(1000); back = await saved(); }
  await p.waitForTimeout(500);
  const upd = await p.evaluate(() => window.__ui);
  ok(back === build && upd.some((e) => e.id === 'offline-progress' && e.kind === 'update' && e.text.includes('تحديث نسخة الأوفلاين')), `an update shows its small chip (${[...new Set(upd.filter((e) => e.kind === 'update').map((e) => e.pct))].join(' ')})`);
  ok(!upd.some((e) => e.id === 'offline-progress' && e.kind === 'first'), 'an update never shows the first-copy card');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
