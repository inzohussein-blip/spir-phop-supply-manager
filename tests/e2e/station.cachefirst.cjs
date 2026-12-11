// Using the stations costs the site nothing once the offline copy is saved: pages open from the
// copy and moving between them too (no page rendered on the server); the update check reads a
// static file (/local-build.json); a new build is still found and downloaded.
const { B, ok, launch, done, resetLocal } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' }); await p.reload();
  const meta = () => p.evaluate(async () => { const m = await (await caches.open('local-meta')).match('/__local-meta'); return m ? m.json() : null; });
  let saved = null;
  for (let i = 0; i < 180 && !saved; i++) { await p.waitForTimeout(1000); saved = await meta(); }
  ok(!!saved, 'offline copy saved');
  const site = await (await p.request.get(B + '/local-build.json')).json();
  ok(site.build && site.build === saved.build, `/local-build.json names the build (${site.build})`);

  // From now on: what reaches the site (not answered by the saved copy).
  const fromSite = [];
  ctx.on('response', (r) => {
    const u = new URL(r.url());
    if (u.origin !== new URL(B).origin || r.fromServiceWorker()) return;
    const kind = r.request().resourceType();
    const rsc = r.request().headers()['rsc'] === '1' || u.searchParams.has('_rsc');
    if (kind === 'document') fromSite.push(`${kind}${rsc ? '/rsc' : ''} ${u.pathname}`);
  });
  // A page's data while moving inside a station (and the menu's prefetches): a static file, never rendered on the server.
  const rendered = []; let rscSeen = 0;
  p.on('response', (r) => {
    const u = new URL(r.url());
    if (u.origin !== new URL(B).origin || !(r.request().headers()['rsc'] === '1' || u.searchParams.has('_rsc'))) return;
    rscSeen++;
    if (r.headers()['x-nextjs-prerender'] !== '1') rendered.push(u.pathname);
  });
  for (const path of ['/station', '/accounts', '/store', '/sync', '/about']) {
    await p.goto(B + path); await p.waitForSelector('aside nav a', { timeout: 20000 });
  }
  // Moving inside a station by its menu: a client navigation (its data from the site), never a full page load.
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  await p.locator('aside a[href="/station/sales"]').first().click();
  await p.waitForURL(/\/station\/sales/, { timeout: 20000 }); await p.waitForTimeout(1500);
  await p.locator('aside a[href="/station/settings"]').first().click();
  await p.waitForURL(/\/station\/settings/, { timeout: 20000 }); await p.waitForTimeout(1500);
  ok(fromSite.length === 0, `opening station pages asks the site for no page${fromSite.length ? ` — asked: ${fromSite.join(', ')}` : ''}`);
  ok(rscSeen > 0 && rendered.length === 0, `moving between station pages: static files only (${rscSeen})${rendered.length ? ` — rendered on the server: ${[...new Set(rendered)].join(', ')}` : ''}`);

  // Moving to those pages again: their data from the saved copy — nothing asked of the site.
  const rscFromSite = [];
  const onCtx = (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(B).origin && !r.fromServiceWorker() && (r.request().headers()['rsc'] === '1' || u.searchParams.has('_rsc'))) rscFromSite.push(u.pathname);
  };
  ctx.on('response', onCtx);
  await p.locator('aside a[href="/station/sales"]').first().click();
  await p.waitForURL(/\/station\/sales/, { timeout: 20000 }); await p.waitForTimeout(1500);
  await p.locator('aside a[href="/station/settings"]').first().click();
  await p.waitForURL(/\/station\/settings/, { timeout: 20000 }); await p.waitForTimeout(1500);
  ctx.off('response', onCtx);
  ok(rscFromSite.length === 0 && await p.locator('aside nav a').count() > 0, `moving between pages seen before asks the site nothing${rscFromSite.length ? ` — asked: ${[...new Set(rscFromSite)].join(', ')}` : ''}`);

  // A new build on the site: found by the static check, downloaded in the background.
  await p.evaluate(async () => {
    const c = await caches.open('local-meta'); const m = await (await c.match('/__local-meta')).json();
    await c.put('/__local-meta', new Response(JSON.stringify({ ...m, build: 'an-older-build', checkedAt: 0 }), { headers: { 'content-type': 'application/json' } }));
  });
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  let back = null;
  for (let i = 0; i < 180; i++) { await p.waitForTimeout(1000); back = await meta(); if (back && back.build === site.build) break; }
  ok(back && back.build === site.build, 'a new build is found (static file) and the copy updated to it');
  // Opening stations again within the hour: no check at all (the build was just checked).
  const checks = [];
  const onCheck = (r) => { if (new URL(r.url()).pathname === '/local-build.json') checks.push(1); };
  ctx.on('request', onCheck);
  for (const path of ['/station', '/accounts']) { await p.goto(B + path); await p.waitForSelector('aside nav a', { timeout: 20000 }); await p.waitForTimeout(1500); }
  ctx.off('request', onCheck);
  ok(checks.length === 0, `stations opened again within the hour ask for no update check (${checks.length})`);
  // «تثبيت التطبيق»: on the welcome page; the installed app opens on the welcome page (from the saved copy), not "/".
  const man = await (await fetch(B + '/manifest.webmanifest')).json();
  ok(man.start_url === '/welcome' && man.icons.some((i) => i.sizes === '192x192') && man.icons.some((i) => i.sizes === '512x512'), `the installed app opens on ${man.start_url}, with its icons`);
  await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="install-app"]', { timeout: 20000 });
  await p.click('[data-testid="install-app-button"]');
  ok(await p.getByTestId('install-app-help').count() === 1 || (await p.getAttribute('[data-testid="install-app"]', 'data-state')) !== 'manual', 'an «install the app» button on the welcome page (the browser\'s window, or the steps)');
  // «تحديث التطبيق»: the site answers, and this is its newest version.
  await p.click('[data-testid="update-app-button"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="update-app"]')?.getAttribute('data-state') === 'latest', null, { timeout: 30000 }).catch(() => {});
  ok((await p.getAttribute('[data-testid="update-app"]', 'data-state')) === 'latest', '«تحديث التطبيق»: the newest version already');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
