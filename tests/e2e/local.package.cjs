// The local-copy package activated without internet (scripts/make-local-package.mjs). Not in the usual
// run: it needs a package built with a test key and started, e.g.
//   node scripts/make-local-package.mjs --key test-pub.json --platform linux --out /tmp/pkg
//   unzip … && PORT=3470 ./spir-local-linux/start.sh
//   E2E_BASE=http://localhost:3470 E2E_LOCAL_KEY=test-priv.json node tests/e2e/local.package.cjs
const fs = require('node:fs');
const { B, ok, launch, done } = require('./lib.cjs');
const { SignJWT, importJWK } = require('jose');
const priv = JSON.parse(fs.readFileSync(process.env.E2E_LOCAL_KEY, 'utf8'));
const sign = async (claims) => new SignJWT(claims).setProtectedHeader({ alg: 'ES256' }).setIssuedAt().sign(await importJWK(priv, 'ES256'));
const DAY = 86400000;
(async () => {
  const info = await (await fetch(B + '/api/license')).json();
  ok(info.enabled === true && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(info.local?.install ?? ''), `the copy asks for a code, with its installation number (${info.local?.install})`);
  const ins = info.local.install;
  const b = await launch();
  const p = await (await b.newContext()).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(B + '/welcome');
  await p.waitForSelector('[data-testid="local-form"]', { timeout: 20000 });
  ok((await p.getByTestId('local-install').innerText()).trim() === ins, 'the activation window shows the installation number');
  ok(await p.locator('text=للتواصل: 0780').count() > 0, 'with the provider\'s contact line from the package');
  ok((await p.goto(B + '/login')).url().includes('/welcome'), 'the admin panel is closed before activation');

  // A code for another installation, then a forged one, then the right one.
  const fill = async (t) => { await p.goto(B + '/welcome'); await p.waitForSelector('[data-testid="local-form"]'); await p.fill('textarea[aria-label="رمز التفعيل"]', t); await p.click('[data-testid="local-form"] button:has-text("تفعيل")'); };
  const base = { typ: 'local', lid: 'lic-1', lab: 'شركة النجف', mods: ['station', 'accounts', 'admin'], until: Date.now() + 30 * DAY };
  await fill(await sign({ ...base, ins: 'AAAA-BBBB-CCCC' }));
  ok((await p.getByTestId('local-error').innerText()).includes('لنسخة أخرى'), 'a code for another copy is refused');
  // Signed with another key (not the provider's).
  const { generateKeyPair } = require('jose');
  const other = await generateKeyPair('ES256');
  await fill(await new SignJWT({ ...base, ins }).setProtectedHeader({ alg: 'ES256' }).setIssuedAt().sign(other.privateKey));
  ok((await p.getByTestId('local-error').innerText()).includes('غير صحيح'), 'a code not signed by the provider is refused');
  await fill(await sign({ ...base, until: Date.now() - DAY, ins }));
  ok((await p.getByTestId('local-error').innerText()).includes('انتهت'), 'an expired code is refused, with the way to renew');
  await fill(await sign({ ...base, ins }));
  await p.waitForSelector('[data-testid="local-form"]', { state: 'detached', timeout: 10000 });
  ok(true, 'the right code activates the copy');
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  ok(await p.locator('[data-testid="local-form"]').count() === 0, 'the sales station opens');
  const login = await p.goto(B + '/login');
  ok(login.url().includes('/login'), 'the admin panel opens (its code includes it)');

  // Another computer of the company: activated with the copy at once.
  const p2 = await (await b.newContext()).newPage();
  await p2.goto(B + '/welcome'); await p2.waitForTimeout(3000);
  await p2.goto(B + '/station'); await p2.waitForSelector('aside nav a', { timeout: 20000 }); await p2.waitForTimeout(1500);
  ok(await p2.locator('[data-testid="local-form"]').count() === 0, 'another computer opening the copy is activated with it');

  ok(errs.length === 0, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
