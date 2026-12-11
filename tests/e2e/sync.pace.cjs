// The automatic sync slows down when nothing moves: every 30 s at first, then 1 → 2 → 5 min after
// rounds that bring nothing in and send nothing out; the page shown again goes straight back to 30 s.
// (A lab database reached through the site costs a request per round: idle computers stay cheap.)
const { B, ok, launch, done, resetLocal, sellTo } = require('./lib.cjs');
const KEY = process.env.E2E_HUB_KEY || '';
(async () => {
  if (!KEY) { console.log('SKIP sync.pace.cjs — start the server with LAN_HUB_KEY and set E2E_HUB_KEY'); ok(!process.env.CI, 'E2E_HUB_KEY is set in CI'); return done(); }
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140))); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الإيقاع ' + Date.now().toString(36));
  await p.goto(B + '/sync/auto'); await p.waitForSelector('[data-testid="hub-key"]', { timeout: 20000 });
  await p.fill('input[aria-label="مفتاح الخادم"]', KEY); await p.click('[data-testid="hub-key"] button'); await p.waitForTimeout(500);
  await p.check('input[aria-label="المزامنة التلقائية"]');
  // A station open with a simulated clock: half an hour passes in seconds.
  await ctx.clock.install();
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  let pulls = 0;
  p.on('request', (r) => { if (r.url().endsWith('/api/company-sync') && (r.postDataJSON() || {}).op === 'pull') pulls++; });
  const pass = async (ms) => { for (let t = 0; t < ms; t += 30_000) { await ctx.clock.fastForward(30_000); await p.waitForTimeout(250); } };
  await pass(60_000); pulls = 0; // let the first rounds (joining, sending the sale) settle
  await pass(30 * 60_000);
  const idle = pulls;
  ok(idle >= 4 && idle <= 20, `30 idle minutes: ${idle} rounds instead of 60 (every 30 s, then 1, 2, 5 min)`);
  pulls = 0;
  await pass(10 * 60_000);
  ok(pulls <= 3, `long idle: about one round every 5 min (${pulls} in 10 min)`);
  // The page shown again: a round at once, then every 30 s again.
  pulls = 0;
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await ctx.clock.fastForward(1000); await p.waitForTimeout(500);
  await pass(60_000);
  ok(pulls >= 3, `shown again: back to every 30 s (${pulls} rounds in the first minute)`);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
