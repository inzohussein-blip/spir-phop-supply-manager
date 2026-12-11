// «ربط مباشر» (مزامنة الموبايل): the computer shows a QR code; the phone opens its link and the two link
// browser to browser (WebRTC), swapping only a short connection card through the site (read once, gone).
// Each sends the other its records, merged on arrival. Here the
// phone is another browser (its own storage) on the same site.
const { B, ok, launch, done, kv, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  // Plain network addresses for WebRTC in the test machine (a real browser names them by mDNS).
  const b1 = await launch(['--disable-features=WebRtcHideLocalIpsWithMdns']);
  const b2 = await launch(['--disable-features=WebRtcHideLocalIpsWithMdns']);
  const errs = [];
  const open = async (b, base) => {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(base + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const stamp = Date.now().toString(36);
  const PCLAB = `مختبر الحاسوب ${stamp}`, PHLAB = `مختبر الموبايل ${stamp}`;
  // The phone: another browser (its own storage) on the same address.
  const phoneBase = B;
  const pc = await open(b1, B), ph = await open(b2, phoneBase);
  await sellTo(pc, PCLAB); await sellTo(ph, PHLAB);

  await pc.goto(B + '/sync/phone'); await pc.waitForSelector('[data-testid="direct-start"]', { timeout: 20000 });
  await pc.click('[data-testid="direct-start"]');
  await pc.waitForSelector('[data-testid="direct-qr"] img', { timeout: 20000 });
  const url = await pc.getAttribute('[data-testid="direct-qr"]', 'data-url');
  ok(/\/sync\/phone#p=[\w-]{20,}$/.test(url ?? ''), 'the computer shows a QR code with a one-time link');

  // The phone opens the code's link (as from its camera).
  await ph.goto(url.replace(B, phoneBase));
  await ph.waitForSelector('[data-testid="direct-linked"]', { timeout: 30000 });
  await pc.waitForSelector('[data-testid="direct-linked"]', { timeout: 30000 });
  ok(!ph.url().includes('#p='), 'linked on both sides, the link out of the address bar');
  const has = async (p, name) => { for (let i = 0; i < 30; i++) { if (((await kv(p, 'station.labs.v1')) || []).some((l) => l.name === name)) return true; await p.waitForTimeout(500); } return false; };
  ok(await has(ph, PCLAB), 'the computer\'s records reached the phone');
  ok(await has(pc, PHLAB), 'and the phone\'s reached the computer');
  ok((await (await fetch(`${B}/api/pair?id=${encodeURIComponent(url.split('#p=')[1])}&slot=offer`)).json()).data === null, 'the connection card is gone from the site once read');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b1.close(); await b2.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
