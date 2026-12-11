// «طلب واحد في اليوم»: once the copy is saved on the device and its pages seen, opening the stations
// and moving between them asks the site nothing; what the device needs from the site (its build, the
// codes, its license) comes in one request a day (/api/daily) — another only the next day.
// The worker's own network requests (what it fetches from the site) are reported to the test.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { B, ok, launch, done, resetLocal } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' }); await p.reload();
  let saved = null;
  for (let i = 0; i < 180 && !saved; i++) { await p.waitForTimeout(1000); saved = await p.evaluate(async () => { const m = await (await caches.open('local-meta')).match('/__local-meta'); return m ? (await m.json()).build : null; }); }
  ok(!!saved, 'the copy is saved on the device');
  const tour = async () => {
    for (const path of ['/welcome', '/station', '/accounts', '/store']) { await p.goto(B + path); await p.waitForTimeout(1500); }
    await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
    for (const h of ['/station/sales', '/station/settings', '/station']) { await p.locator(`aside a[href="${h}"]`).first().click(); await p.waitForTimeout(1500); }
  };
  await tour(); // the first visit of each page keeps its data
  // From now on: every request that reaches the site — a page's not answered by the saved copy,
  // and the worker's own (it fetches from the site what the copy lacks).
  const site = [];
  const mine = (u) => new URL(u).origin === new URL(B).origin;
  const onResponse = (r) => { if (mine(r.url()) && !r.fromServiceWorker()) site.push('page ' + new URL(r.url()).pathname); };
  const onWorker = (r) => { if (r.serviceWorker() && mine(r.url())) site.push('worker ' + new URL(r.url()).pathname); };
  ctx.on('response', onResponse); ctx.on('request', onWorker);
  await p.waitForTimeout(500); site.length = 0;
  await tour();
  const seen = [...site];
  ok(seen.filter((x) => !x.endsWith('/local-sw.js')).length === 0, `the same day, opening and moving between the stations asks the site nothing${seen.length ? ` — asked: ${[...new Set(seen)].join(', ')}` : ''}`);
  // A document never opened before (a new invoice, receipt, statement, device card): from the saved copy too.
  // (A first round keeps the data of the pages they link to; the second round's ids are new again.)
  await p.evaluate(() => localStorage.setItem('local.daily.at', String(Date.now())));
  const docRound = async (n) => { for (const path of ['/station/invoice/new-sale-', '/station/receipt/new-receipt-', '/station/statement/lab-', '/guide/device/dev-']) { await p.goto(B + path + n); await p.waitForTimeout(1500); } };
  await docRound(1);
  site.length = 0;
  await docRound(2);
  const docs = site.filter((x) => !x.endsWith('/local-sw.js'));
  ok(docs.length === 0, `documents never opened before open from the saved copy${docs.length ? ` — asked: ${[...new Set(docs)].join(', ')}` : ''}`);
  // On the site itself: any id is the one built page, from the CDN — never rendered on the server per id.
  const head = await (await fetch(B + '/station/invoice/never-seen-' + Date.now())).headers;
  ok(/^1/.test(head.get('x-nextjs-prerender') ?? ''), 'the site answers a new id with the one built page (not rendered for it)');
  // A day later: one request for everything.
  await p.evaluate(() => localStorage.setItem('local.daily.at', String(Date.now() - 25 * 3600_000)));
  site.length = 0;
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 }); await p.waitForTimeout(2500);
  await p.goto(B + '/accounts'); await p.waitForTimeout(2500);
  const day2 = site.filter((x) => !x.endsWith('/local-sw.js'));
  ok(day2.length === 1 && day2[0].endsWith('/api/daily'), `the next day: one request (${day2.join(', ') || 'none'})`);
  ctx.off('response', onResponse); ctx.off('request', onWorker);
  // The site's root worker (/sw.js, scope "/"): keeps no files of its own (it used to re-fetch every
  // script on each request) and leaves the stations' copy in place.
  await p.evaluate(() => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}));
  await p.goto(B + '/welcome'); await p.waitForTimeout(3000);
  const keys = await p.evaluate(() => caches.keys());
  ok(!keys.some((k) => k.startsWith('lab-cache-')), `the root worker keeps no files of its own (${keys.join(', ')})`);
  ok(await p.evaluate(async () => !!(await (await caches.open('local-meta')).match('/__local-meta'))), 'the stations\' saved copy is kept');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
