// The company keeps working if the provider's server goes away (or is replaced):
//  - the device keeps the provider's key from its activation: an unsigned «not found» (an empty new
//    database, another server on the same address), a refusal or a license signed with another key
//    is ignored; a real stop from the provider (signed) still locks;
//  - «ضمان الاستمرارية» (per code): past the end date, with no answer from the server for 14 days,
//    the stations keep working for the owner's chosen days — then lock;
//  - «رمز تجديد بلا إنترنت»: a signed renewal pasted on the device opens it without internet;
//  - the codes backup carries the signing key encrypted with a passphrase (a wrong one restores nothing).
const { B, OWNER, ok, launch, done } = require('./lib.cjs');
const HDR = { 'x-forwarded-for': '10.20.30.47' };
const LAB = 'شركة الاستمرارية ' + Date.now().toString(36);
const DAY = 86400000;
(async () => {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose');
  const b = await launch();
  const errs = [];
  const q = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await q.goto(B + '/license');
  const api = (body) => q.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  ok((await api({ op: 'login', password: OWNER })).ok === true, 'owner signs in');
  const made = await api({ op: 'create', lab: LAB, days: 30 });
  const id = made.row.id;

  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: HDR });
  const d = await ctx.newPage(); d.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  d.on('dialog', (x) => x.accept());
  await d.goto(B + '/welcome'); await d.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
  await d.fill('input[aria-label="رمز الشركة"]', made.code); await d.click('button:has-text("تفعيل")'); await d.waitForTimeout(1500);
  ok(await d.locator('div[role=dialog]').count() === 0, 'device activated');
  const lic = () => d.evaluate(() => JSON.parse(localStorage.getItem('local.license.v1')));
  const pin = await d.evaluate(() => JSON.parse(localStorage.getItem('local.license.pin.v1')));
  ok(!!pin?.x && pin.x === (await lic()).pub.x, 'the provider\'s key is kept from the activation');
  const payload = JSON.parse(Buffer.from((await lic()).token.split('.')[1], 'base64url').toString());
  const until = payload.until;
  const stale = () => d.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1')); s.checkedAt = 0; localStorage.setItem('local.license.v1', JSON.stringify(s)); });
  const open = async (path = '/station') => { await d.goto(B + path); await d.waitForTimeout(2200); return await d.locator('div[role=dialog]').count() === 0; };

  // ── Another server on the same address (or an empty new database) ──
  const other = await generateKeyPair('ES256', { extractable: true });
  const otherPub = await exportJWK(other.publicKey);
  const sign = (p) => new SignJWT(p).setProtectedHeader({ alg: 'ES256' }).setIssuedAt().sign(other.privateKey);
  const forged = [
    ['unsigned «not found»', { status: 404, body: { ok: false, error: 'not_found' } }],
    ['«stopped» with a refusal signed by another key', { status: 403, body: { ok: false, error: 'stopped', proof: await sign({ typ: 'refusal', lid: id, dev: payload.dev, error: 'stopped' }) } }],
    ['a license signed by another key', { status: 200, body: { ok: true, token: await sign({ lid: id, lab: 'X', dev: payload.dev, mods: ['station'], until: Date.now() + 999 * DAY }), pub: otherPub, now: Date.now() } }],
  ];
  for (const [label, r] of forged) {
    // The device's license comes back in its daily request (/api/daily), as /api/license/check answered it.
    await ctx.route('**/api/daily', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ build: '', enabled: true, contact: '', signup: false, license: { ...r.body, status: r.status } }) }));
    await stale();
    const opened = await open();
    const s = await lic();
    ok(opened && !s.blocked && s.pub.x === pin.x, `${label}: ignored, the device stays open on its own license`);
    await ctx.unroute('**/api/daily');
  }
  ok(!!(await lic()).keyChanged && (await d.locator('[data-testid="license-notice"]').innerText().catch(() => '')).includes('مفتاح التوقيع'), 'a license with another key is noted: «enter your code again»');
  await d.evaluate(() => { const s = JSON.parse(localStorage.getItem('local.license.v1')); delete s.keyChanged; localStorage.setItem('local.license.v1', JSON.stringify(s)); });
  // «codes switched off» from another server: unsigned, or signed with another key → ignored.
  for (const [label, body] of [['unsigned «codes off»', { enabled: false, contact: '', signup: false }], ['«codes off» signed by another key', { enabled: false, contact: '', signup: false, off: await sign({ typ: 'off' }) }]]) {
    await ctx.route('**/api/daily', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ build: '', ...body, license: null }) }));
    await d.evaluate(() => localStorage.removeItem('local.license.enabledAt')); // asked again at once (else once a day)
    await d.goto(B + '/station'); await d.waitForTimeout(2200);
    ok(await d.evaluate(() => localStorage.getItem('local.license.enabled')) === '1', `${label}: ignored, the device keeps checking its license`);
    await ctx.unroute('**/api/daily');
  }

  // ── The provider's own stop (signed) still locks; resuming opens again ──
  await api({ op: 'update', id, change: { action: 'stop' } });
  await stale();
  ok(!(await open()) && (await lic()).blocked?.error === 'stopped', 'the provider\'s stop (signed refusal) locks the device');
  await api({ op: 'update', id, change: { action: 'resume' } });
  await stale();
  ok(await open() && !(await lic()).blocked, 'resumed: the device opens again');

  // ── The server gone: past the end date ──
  await ctx.route('**/api/{license**,daily}', (route) => route.abort());
  await ctx.clock.install({ time: until + 20 * DAY });
  ok(!(await open()), 'no continuity: 20 days past the end with no server → locked');
  // «ضمان الاستمرارية» 30 days: the device picks it up at its next online check.
  await ctx.unroute('**/api/{license**,daily}');
  await d.evaluate(() => localStorage.removeItem('local.license.seen.v1'));
  await ctx.clock.setSystemTime(Date.now());
  await api({ op: 'update', id, change: { action: 'continuity', days: 30 } });
  await stale();
  await open();
  const p2 = JSON.parse(Buffer.from((await lic()).token.split('.')[1], 'base64url').toString());
  ok(p2.cont === 30, 'continuity signed into the device\'s license (30 days)');
  await ctx.route('**/api/{license**,daily}', (route) => route.abort());
  await ctx.clock.setSystemTime(p2.until + 20 * DAY);
  ok(await open(), 'continuity: 20 days past the end, server silent for weeks → the stations keep working');
  ok((await d.locator('[data-testid="license-notice"]').innerText()).includes('ضمان الاستمرارية'), 'continuity: a notice says so, with the new end');
  await ctx.clock.setSystemTime(p2.until + 40 * DAY);
  ok(!(await open()), 'continuity over (40 days past the end) → locked');

  // ── «رمز تجديد بلا إنترنت» ──
  const rn = await api({ op: 'update', id, change: { action: 'offline_renew', days: 90 } });
  ok(typeof rn.code === 'string' && rn.code.split('.').length === 3 && rn.row.expires_at > p2.until, 'owner issues a renewal (the code is extended on the server too)');
  await d.locator('summary:has-text("رمز تجديد")').click();
  await d.fill('[data-testid="renew-form"] textarea', 'not-a-code');
  await d.click('[data-testid="renew-form"] button');
  ok((await d.getByTestId('renew-error').innerText()).includes('غير صحيح'), 'a wrong renewal is refused');
  await d.fill('[data-testid="renew-form"] textarea', rn.code);
  await d.click('[data-testid="renew-form"] button'); await d.waitForTimeout(800);
  ok(await d.locator('div[role=dialog]').count() === 0 && await open(), 'the renewal opens the device without internet');
  await ctx.unroute('**/api/{license**,daily}');
  await d.evaluate(() => localStorage.removeItem('local.license.seen.v1'));
  await ctx.clock.setSystemTime(Date.now());

  // ── A company's local copy (the package), activated without internet ──
  const key = await (await fetch(B + '/api/license/key')).json();
  ok(key.ok && key.pub?.x && !key.pub.d && key.pub.x === pin.x, 'the public key for a local-copy package (never the private part)');
  ok((await api({ op: 'update', id, change: { action: 'local_activate', install: 'bad' } })).code === undefined, 'a local activation needs a full installation number');
  const la = await api({ op: 'update', id, change: { action: 'local_activate', install: 'k7qm 2xrp 9fhd' } });
  const lp = la.code ? JSON.parse(Buffer.from(la.code.split('.')[1], 'base64url').toString()) : {};
  ok(lp.typ === 'local' && lp.ins === 'K7QM-2XRP-9FHD' && lp.lid === id && lp.until === la.row.expires_at && Array.isArray(lp.mods), 'an activation code for that copy only, with the code\'s stations and end date');
  ok(la.row && (await (await fetch(B + '/api/license/local', { method: 'POST', body: '{}' })).json()).error === 'disabled', 'the site itself takes no local activation');

  // ── The codes backup with the signing key ──
  const g = await q.evaluate(async () => (await fetch('/api/license/admin')).json());
  ok(/^[0-9A-F]{12}$/.test(g.storage.keyId), `the signing key's fingerprint is shown (${g.storage.keyId})`);
  ok((await api({ op: 'backup', pass: 'short' })).error === 'short_pass', 'a short passphrase is refused');
  const plain = await api({ op: 'backup' });
  ok(plain.ok && !plain.backup.signing, 'without a passphrase: no key in the file');
  const bk = await api({ op: 'backup', pass: 'كلمة سر طويلة 123' });
  ok(bk.ok && bk.backup.signing && !JSON.stringify(bk.backup.signing).includes('"d"'), 'with a passphrase: the key, encrypted');
  const wrong = await api({ op: 'restore', backup: bk.backup, pass: 'wrong passphrase' });
  ok(wrong.ok && wrong.key === 'wrong_pass' && wrong.licenses === 0, 'wrong passphrase: nothing restored');
  const right = await api({ op: 'restore', backup: bk.backup, pass: 'كلمة سر طويلة 123' });
  ok(right.ok && right.key === 'restored' && right.licenses >= 1, 'right passphrase: the key and the codes restored');
  const g2 = await q.evaluate(async () => (await fetch('/api/license/admin')).json());
  ok(g2.storage.keyId === g.storage.keyId, 'same key after the restore');
  await stale();
  ok(await open() && !(await lic()).keyChanged && (await lic()).checkedAt > 0, 'the device accepts the restored server\'s license');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
