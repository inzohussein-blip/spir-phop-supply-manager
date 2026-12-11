// «مزامنة الموبايل»: the computer running the local copy (its network hub) shows a QR code with its
// address and key; the phone opens it and is joined, syncing at once. The computer's own browser takes
// the key from the start window (#hub=…, on localhost only). The phone here is another address of the
// same server (127.0.0.1: its own browser storage, as a phone has).
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
const KEY = process.env.E2E_HUB_KEY || '';
(async () => {
  if (!KEY) { console.log('SKIP sync.phone.cjs — start the server with LAN_HUB_KEY and set E2E_HUB_KEY'); ok(!process.env.CI, 'E2E_HUB_KEY is set in CI'); return done(); }
  const b = await launch();
  const errs = [];
  const open = async (base) => {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(base + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const LAB = `مختبر الموبايل ${Date.now().toString(36)}`;
  const pc = await open(B);
  await sellTo(pc, LAB);
  // The start window opens the computer's browser with the key: kept, sync on, the address cleaned.
  await pc.goto(B + `/welcome#hub=${encodeURIComponent(KEY)}`); await pc.waitForTimeout(1500);
  const [k1, on1] = await pc.evaluate(() => [localStorage.getItem('lab-hub-key'), localStorage.getItem('lab-company-sync')]);
  ok(k1 === KEY && on1 === '1' && !pc.url().includes('#hub'), 'the computer\'s browser takes the key from the start window, sync on, the address cleaned');
  // The window: a QR code with this computer's address and the key.
  await pc.goto(B + '/sync/phone'); await pc.waitForSelector('[data-testid="phone-qr"]', { timeout: 20000 });
  const url = await pc.getAttribute('[data-testid="phone-qr"]', 'data-url');
  ok(/^http:\/\/[\d.]+:\d+\/sync\/phone#k=/.test(url ?? '') && url.endsWith(encodeURIComponent(KEY)) && await pc.locator('[data-testid="phone-qr"] img').count() === 1, `a QR code for the phone (${(url ?? '').replace(/#k=.*/, '#k=…')})`);
  // The key never travels from the server.
  ok(!JSON.stringify(await (await fetch(B + '/api/company-sync')).json()).includes(KEY), 'the server gives its addresses, never its key');

  // The phone (another address of the same server = another browser store) opens the code's link.
  const phoneBase = B.replace('localhost', '127.0.0.1');
  const ph = await open(phoneBase);
  await ph.goto(phoneBase + `/sync/phone#k=${encodeURIComponent(KEY)}`);
  await ph.waitForSelector('[data-testid="phone-joined"]', { timeout: 20000 });
  ok(!ph.url().includes('#k='), 'the phone is joined, the key out of the address bar');
  for (let i = 0; i < 60 && (await ph.getAttribute('[data-testid="phone-sync-state"]', 'data-state')) !== 'ok'; i++) await ph.waitForTimeout(500);
  ok((await ph.getAttribute('[data-testid="phone-sync-state"]', 'data-state')) === 'ok', 'and syncing');
  // The computer's records reach the phone.
  await pc.goto(B + '/sync/auto'); await pc.waitForSelector('[data-testid="company-sync-now"]', { timeout: 20000 }); await pc.click('[data-testid="company-sync-now"]'); await pc.waitForTimeout(2000);
  await ph.goto(phoneBase + '/sync/auto'); await ph.waitForSelector('[data-testid="company-sync-now"]', { timeout: 20000 }); await ph.click('[data-testid="company-sync-now"]');
  let got = false;
  for (let i = 0; i < 30 && !got; i++) { await ph.waitForTimeout(500); got = ((await kv(ph, 'station.labs.v1')) || []).some((l) => l.name === LAB); }
  ok(got, 'the computer\'s lab is on the phone');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
