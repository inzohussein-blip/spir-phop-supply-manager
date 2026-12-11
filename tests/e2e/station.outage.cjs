// The site going down must not stop a company: with the offline copy saved, the station keeps
// working while the server is (1) off, (2) answering every request with an error, (3) hanging —
// and every other station (and the reps' phone window «مندوب») opens too.
// Starts its own server (needs a build: `npm run build`), on E2E_OUTAGE_PORT (default 3471).
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const lib = require('./lib.cjs');
const { ok, launch, done, resetLocal, kv } = lib;
const PORT = Number(process.env.E2E_OUTAGE_PORT || 3471);
const B = `http://localhost:${PORT}`;
const ROOT = path.join(__dirname, '..', '..');

function startNext() {
  const env = { ...process.env, PORT: String(PORT) };
  delete env.LICENSE_ADMIN_PASSWORD; // lab codes off: this is about the site being down
  delete env.ADMIN_PANEL_OPEN; // the site as deployed: the full admin panel off («قريباً»)
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next', { paths: [ROOT] }), 'start', '-p', String(PORT)], { cwd: ROOT, env, stdio: 'ignore' });
  return child;
}
async function waitUp() {
  for (let i = 0; i < 90; i++) {
    const up = await new Promise((res) => http.get(`${B}/welcome`, (r) => { r.resume(); res(r.statusCode === 200); }).on('error', () => res(false)));
    if (up) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}
// lib.sellTo works on E2E_BASE; this file runs its own server.
async function sellToHere(page, lab) { const prev = process.env.E2E_BASE; delete require.cache[require.resolve('./lib.cjs')]; process.env.E2E_BASE = B; const l = require('./lib.cjs'); try { await l.sellTo(page, lab); } finally { process.env.E2E_BASE = prev; } }
const stop = (child) => new Promise((res) => { child.once('exit', res); child.kill('SIGTERM'); setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 5000); });
const listen = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(PORT, () => res(s)); });
const close = (s) => new Promise((res) => { s.closeAllConnections?.(); s.close(() => res()); });

(async () => {
  let next = startNext();
  ok(await waitUp(), 'site started');
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' }); await p.reload();
  let saved = null;
  for (let i = 0; i < 180 && !saved; i++) {
    await p.waitForTimeout(1000);
    saved = await p.evaluate(async () => { const m = await (await caches.open('local-meta')).match('/__local-meta'); return m ? (await m.json()).build : null; });
  }
  ok(!!saved, 'offline copy saved');
  // The full admin panel is switched off by default: its pages lead back to the welcome page. (Its card's
  // «قريباً» is written when the site is built — the tests' build has the panel open for the admin suites.)
  const login = await p.goto(B + '/login');
  ok(new URL(login.url()).pathname === '/welcome', `the full admin panel is off, its pages lead to the welcome page (${new URL(login.url()).pathname})`);
  // A sale made while the site is up.
  await sellToHere(p, 'مختبر قبل التوقف');

  const works = async (label) => {
    const t0 = Date.now();
    await p.goto(B + '/station', { timeout: 30000 }).catch(() => {});
    const opened = await p.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 }).then(() => true, () => false);
    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    ok(opened, `${label}: station opens (${secs} s)`);
    if (!opened) return;
    // Move to another page inside the station (client navigation falls back to the saved copy).
    await p.locator('a[href="/station/sales"]').first().click();
    const listed = await p.waitForSelector('td:has-text("مختبر قبل التوقف")', { timeout: 20000 }).then(() => true, () => false);
    ok(listed, `${label}: sales page opens with the saved sale`);
    ok(((await kv(p, 'station.sales.v1')) || []).length >= 1, `${label}: data intact`);
  };

  // Every station opens once online (as a user would), so its scope's worker is in place.
  const STATIONS = [['/accounts', 'accounts'], ['/accounts/dashboard', 'accounts'], ['/guide', 'guide'], ['/store', 'store'], ['/store/lots', 'store'], ['/roster', 'roster'], ['/sync', 'sync'], ['/reps', 'reps'], ['/reps/field', 'reps'], ['/about', 'about'], ['/mandoob', 'mandoob'], ['/mandoob/visits', 'mandoob']];
  for (const [path, cls] of STATIONS) { await p.goto(B + path); await p.waitForSelector(`.${cls}.min-h-screen`, { timeout: 20000 }); }
  // The reps' phone window keeps its own small copy (only its pages): saved once it was opened online.
  let phoneCopy = null;
  for (let i = 0; i < 120 && !phoneCopy; i++) {
    await p.waitForTimeout(1000);
    phoneCopy = await p.evaluate(async () => { const m = await (await caches.open('local-meta-mandoob')).match('/__local-meta'); if (!m) return null; const meta = await m.json(); return (await (await caches.open(meta.cache)).keys()).filter((r) => r.mode === 'navigate' || !/\/_next\//.test(r.url)).map((r) => new URL(r.url).pathname); });
  }
  ok(!!phoneCopy && phoneCopy.includes('/mandoob') && !phoneCopy.some((u) => u.startsWith('/station') || u.startsWith('/accounts')), `the reps' window saved only its own pages (${(phoneCopy || []).filter((u) => !/\.(png|svg|webmanifest)$/.test(u)).join(' ')})`);
  const others = async (label) => {
    const shut = [];
    for (const [path, cls] of STATIONS) {
      await p.goto(B + path, { timeout: 30000 }).catch(() => {});
      const opened = await p.waitForSelector(`.${cls}.min-h-screen`, { timeout: 15000 }).then(() => true, () => false);
      if (!opened || new URL(p.url()).pathname !== path) shut.push(path);
    }
    ok(shut.length === 0, `${label}: every station opens (${STATIONS.length} pages)${shut.length ? ` — not: ${shut.join(' ')}` : ''}`);
  };

  await stop(next);
  await works('server off');
  await others('server off');

  const failing = await listen((req, res) => { res.writeHead(500, { 'content-type': 'text/html' }); res.end('<h1>Internal Server Error</h1>'); });
  await works('server answering 500');
  await others('server answering 500');
  await close(failing);

  // The internet back, the hosting stopped: every address answers with the hosting's own page —
  // «not found» (404), or a «deployment paused» page with 200. Nothing of it replaces the saved copy.
  const saleId = ((await kv(p, 'station.sales.v1')) || [])[0]?.id;
  const metaNow = () => p.evaluate(async () => { const m = await (await caches.open('local-meta')).match('/__local-meta'); return m ? (await m.json()).build : null; });
  for (const [label, status] of [['hosting stopped (404 page)', 404], ['hosting paused (200 page)', 200]]) {
    const host = await listen((req, res) => { res.writeHead(status, { 'content-type': 'text/html' }); res.end('<!doctype html><title>Paused</title><h1>This deployment is paused</h1>'); });
    await works(label);
    // An invoice (its page asks the site first): from the copy, not the hosting's page.
    await p.goto(`${B}/station/invoice/${saleId}`, { timeout: 30000 }).catch(() => {});
    ok(await p.waitForSelector('#doc-sheet', { timeout: 20000 }).then(() => true, () => false) && !(await p.content()).includes('deployment is paused'), `${label}: an invoice opens from the copy`);
    // «تحديث التطبيق» and the daily check: the site does not answer as itself → nothing changes.
    await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="update-app-button"]', { timeout: 20000 });
    await p.click('[data-testid="update-app-button"]');
    await p.waitForFunction(() => { const s = document.querySelector('[data-testid="update-app"]')?.getAttribute('data-state'); return s && s !== 'checking' && s !== 'idle'; }, null, { timeout: 30000 }).catch(() => {});
    ok((await p.getAttribute('[data-testid="update-app"]', 'data-state')) === 'unreachable' && (await metaNow()) === saved, `${label}: «تحديث التطبيق» says the site cannot be reached, the copy stays (${await metaNow()})`);
    await others(label);
    await close(host);
  }

  const hanging = await listen(() => { /* never answers */ });
  await works('server hanging');
  await close(hanging);

  // Back up: the station is served by the site again.
  next = startNext();
  ok(await waitUp(), 'site back up');
  await works('site back');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  await stop(next);
  done();
})().catch((e) => { console.error(e); process.exit(1); });
