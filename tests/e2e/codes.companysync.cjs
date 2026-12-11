// «المزامنة التلقائية» of a company's computers (switched on in «محطة المزامنة»): two computers of
// company A exchange their sales through A's own database; company B's computer never
// sees them, and A's never see B's. The server serves only a device presenting its signed license:
// a code and a device id alone, or another company's license, get nothing. A sync file of company B
// does not go into company A's computer. A company without a database of its own is told to link one
// (the site's database keeps only the codes).
const { B, OWNER, ok, launch, done, kv, sellTo } = require('./lib.cjs');
const { PG, freshDb, waitFor } = require('./pgfake.cjs');
const HDR = { 'x-forwarded-for': '10.20.30.47' };
const TAG = Date.now().toString(36);
const A = 'شركة أ ' + TAG, BB = 'شركة ب ' + TAG;

(async () => {
  if (!PG) { console.log('SKIP codes.companysync.cjs — set E2E_PG_URL'); ok(!process.env.CI, 'E2E_PG_URL is set in CI'); return done(); }
  const dbA = await freshDb('cosynca'), dbB = await freshDb('cosyncb');
  const b = await launch();
  const errs = [];
  const o = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await o.goto(B + '/license');
  const api = (body) => o.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  ok((await api({ op: 'login', password: OWNER })).ok === true, 'owner signs in');
  const ca = await api({ op: 'create', lab: A, days: 30, maxDevices: 2 });
  const cb = await api({ op: 'create', lab: BB, days: 30 });
  const cc = await api({ op: 'create', lab: 'شركة ج ' + TAG, days: 30 });
  ok(!!ca.code && !!cb.code && !!cc.code, 'company A (2 computers), company B, and company C (no database of its own)');
  const linkA = await api({ op: 'admin_db_set', id: ca.row.id, conn: dbA.url, first: { username: 'admin', password: 'pass-a-1' } });
  const linkB = await api({ op: 'admin_db_set', id: cb.row.id, conn: dbB.url, first: { username: 'admin', password: 'pass-b-1' } });
  ok(linkA.ok && linkB.ok, 'A and B each link a database of their own');

  const computer = async (code, name) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, extraHTTPHeaders: HDR, acceptDownloads: true });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${name} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await p.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
    await p.fill('input[aria-label="رمز الشركة"]', code); await p.click('button:has-text("تفعيل")'); await p.waitForTimeout(1500);
    return p;
  };
  const a1 = await computer(ca.code, 'a1'), a2 = await computer(ca.code, 'a2'), b1 = await computer(cb.code, 'b1');
  const LA1 = `مختبر أ1 ${TAG}`, LA2 = `مختبر أ2 ${TAG}`, LB = `مختبر ب ${TAG}`;
  await sellTo(a1, LA1); await sellTo(a2, LA2); await sellTo(b1, LB);

  const labs = async (p) => ((await kv(p, 'station.labs.v1')) || []).map((l) => l.name);
  const switchOn = async (p) => {
    await p.goto(B + '/sync/auto'); await p.waitForSelector('[data-testid="company-sync"]', { timeout: 20000 });
    await p.check('input[aria-label="المزامنة التلقائية"]');
    return waitFor(async () => (await p.getAttribute('[data-testid="company-sync"]', 'data-state')) === 'ok', 30000);
  };
  const syncNow = async (p) => {
    await p.goto(B + '/sync/auto'); await p.waitForSelector('[data-testid="company-sync-now"]', { timeout: 20000 });
    await p.click('[data-testid="company-sync-now"]');
    await waitFor(async () => (await p.getAttribute('[data-testid="company-sync"]', 'data-state')) === 'ok', 30000);
  };
  ok(!!(await switchOn(a1)), 'A1: automatic sync on → synced');
  ok(!!(await switchOn(a2)), 'A2: on → synced');
  ok(!!(await switchOn(b1)), 'B1: on → synced');
  await syncNow(a1); await syncNow(a2); await syncNow(b1);

  const l1 = await labs(a1), l2 = await labs(a2), lb = await labs(b1);
  ok(l1.includes(LA2) && l2.includes(LA1), 'A1 and A2 have each other\'s labs');
  ok(((await kv(a1, 'station.sales.v1')) || []).some((s) => s.lab_name === LA2), 'and each other\'s sales');
  ok(!lb.includes(LA1) && !lb.includes(LA2), 'company B\'s computer has none of A\'s records');

  // ── Pictures travel too: A1's logo reaches A2 (not B1) ──
  const png = require('node:path').join(require('node:os').tmpdir(), 'cosync-logo.png');
  require('node:fs').writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAHElEQVQYV2NkYGD4z8DAwMgABXAGNgGwSgwVAFbmAgXQdISfAAAAAElFTkSuQmCC', 'base64'));
  await a1.goto(B + '/station/settings'); await a1.waitForSelector('[data-testid="set-company"]', { timeout: 20000 });
  await a1.setInputFiles('input[type=file][aria-label="شعار الشركة"]', png); await a1.waitForTimeout(1200);
  await syncNow(a1); await syncNow(a2); await a2.waitForTimeout(1500); await syncNow(a2);
  const logo2 = ((await kv(a2, 'station.settings.v1')) || {}).logo || '';
  const logoB = ((await kv(b1, 'station.settings.v1')) || {}).logo || '';
  ok(/^data:image\//.test(logo2) && !logoB, 'A1\'s logo reached A2 (and not B1)');
  ok(!l1.includes(LB) && !l2.includes(LB), 'company A\'s computers have none of B\'s');

  // ── The server: signed license only, and only its own company ──
  const proof = (p) => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1') || 'null'); const dev = localStorage.getItem('local.device.v1'); return { token: s && s.token, device: dev }; });
  const post = (p, url, body) => p.evaluate(async ([url, body]) => { const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; }, [url, body]);
  const pa = await proof(a1), pb = await proof(b1);
  ok(!!pa.token && !!pb.token && !!pa.device, 'devices hold signed licenses');
  const noTok = await post(b1, '/api/company-sync', { op: 'pull', since: 0, node: 'x', lid: ca.row.id, device: pa.device });
  ok(noTok.status === 403, `a code and device id without the license get nothing (${noTok.status})`);
  const mixed = await post(b1, '/api/company-sync', { op: 'pull', since: 0, node: 'x', token: pb.token, device: pa.device });
  ok(mixed.status === 403, 'B\'s license with A\'s device id gets nothing');
  const forged = await post(b1, '/api/company-sync', { op: 'pull', since: 0, node: 'x', token: pa.token.slice(0, -4) + 'AAAA', device: pa.device });
  ok(forged.status === 403, 'an altered license gets nothing');
  const own = await post(b1, '/api/company-sync', { op: 'pull', since: 0, node: 'x', token: pb.token, device: pb.device });
  const txt = JSON.stringify(own.body);
  ok(own.status === 200 && txt.includes(LB) && !txt.includes(LA1) && !txt.includes(LA2), 'B\'s license reads only B\'s records');
  const legacy = await post(b1, '/api/labsync', { op: 'probe', lid: ca.row.id, device: pa.device });
  ok(legacy.status === 403, 'the lab-database sync also asks for the signed license');

  const bk = await post(b1, '/api/panel-backup', { app: 'spir-panel-backup', version: 1, at: 0, tables: {} });
  const bkGet = await b1.evaluate(async () => (await fetch('/api/panel-backup')).status);
  ok(bk.status === 403 && bkGet === 403, 'without a company\'s panel sign-in, the panel backup gives and takes nothing');

  // ── Files: B's sync file does not go into A's computer ──
  await b1.goto(B + '/sync/file'); await b1.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
  const [dl] = await Promise.all([b1.waitForEvent('download'), b1.click('[data-testid="sync-export"]')]);
  await a1.goto(B + '/sync/file'); await a1.waitForSelector('[data-testid="sync-export"]', { timeout: 20000 });
  await a1.setInputFiles('[data-testid="sync-file"]', await dl.path());
  await a1.click('[data-testid="sync-apply"]');
  await a1.waitForSelector('[data-testid="sync-result"]', { timeout: 15000 });
  ok((await a1.getByTestId('sync-result').innerText()).includes('شركة أخرى') && !(await labs(a1)).includes(LB), 'company B\'s sync file is refused on company A\'s computer');

  // ── Company C has no database of its own: it syncs in its own section of the site's database
  //    (as in spir-lab-manager, while «تحتاج قاعدة خاصة» is off) and sees nobody else's records ──
  const c1 = await computer(cc.code, 'c1');
  await c1.goto(B + '/sync/auto'); await c1.waitForSelector('[data-testid="company-sync"]', { timeout: 20000 });
  await c1.check('input[aria-label="المزامنة التلقائية"]');
  ok(!!(await waitFor(async () => (await c1.getAttribute('[data-testid="company-sync"]', 'data-state')) === 'ok', 30000)), 'company C (no database): syncs in its own section');
  ok(!(await labs(c1)).includes(LA1) && !(await labs(c1)).includes(LB), 'company C gets neither A\'s nor B\'s records');
  ok((await dbA.query(`select count(*)::int as n from lab_sync_records`))[0].n > 0 && (await dbB.query(`select count(*)::int as n from lab_sync_records`))[0].n > 0, 'A\'s and B\'s records are in their own databases');

  // ── Switched off: this computer stops, its data stays ──
  await a2.goto(B + '/sync/auto'); await a2.waitForSelector('[data-testid="company-sync"]', { timeout: 20000 });
  await a2.uncheck('input[aria-label="المزامنة التلقائية"]'); await a2.waitForTimeout(800);
  ok((await a2.getAttribute('[data-testid="company-sync"]', 'data-state')) === 'off' && (await labs(a2)).includes(LA1), 'switched off: its records stay');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  for (const d of [dbA, dbB]) await d.drop().catch(() => {});
  done();
})().catch((e) => { console.error(e); process.exit(1); });
