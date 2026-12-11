// «محطة المندوبين والتوصيل» on its own (no company codes): reps with their details, rate and labs; the names
// and rates reach the sales station's point of sale; each rep's month of commission from the
// invoices that name them. Online parts say they need the company's code.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await p.goto(B + '/welcome'); await p.waitForTimeout(800);
  ok(await p.locator('[data-testid="reps-card"]').count() === 1, 'welcome: «محطة المندوبين والتوصيل» among the stations');
  const LAB = 'زبون المندوب';
  await sellTo(p, LAB);

  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="rep-form"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب الجنوب');
  await p.fill('input[aria-label="هاتف المندوب"]', '07801112222');
  await p.fill('input[aria-label="عمولة المندوب"]', '5');
  await p.check(`input[aria-label="زبون ${LAB}"]`);
  await p.click('[data-testid="rep-save"]'); await p.waitForTimeout(400);
  const rep = ((await kv(p, 'reps.list.v1')) || [])[0];
  ok(rep && rep.name === 'مندوب الجنوب' && rep.rate === 5 && rep.labs.length === 1, 'a rep with phone, 5% and one lab');
  const prefs = await kv(p, 'station.prefs.v1');
  ok(prefs.reps.includes('مندوب الجنوب') && prefs.repRates['مندوب الجنوب'] === 5, 'the rep and rate reach the sales station (its point of sale names the rep)');

  // The sale names the rep → 5% of 100,000 this month.
  const sales = await kv(p, 'station.sales.v1');
  await kvPut(p, 'station.sales.v1', sales.map((s) => ({ ...s, rep: 'مندوب الجنوب' })));
  await p.goto(B + '/reps/commissions'); await p.waitForSelector('[data-testid="reps-commissions"]', { timeout: 20000 });
  ok((await p.locator('tr[data-rep="مندوب الجنوب"] [data-testid="rep-commission"]').innerText()).includes('5,000'), 'commission: 5% of 100,000 = 5,000');
  await p.goto(B + '/reps/settings'); await p.waitForSelector('[data-testid="reps-settings"]');
  await p.selectOption('select[aria-label="أساس العمولة"]', 'profit'); await p.click('[data-testid="reps-settings-save"]'); await p.waitForTimeout(300);
  await p.goto(B + '/reps/commissions'); await p.waitForSelector('[data-testid="reps-commissions"]');
  ok((await p.locator('tr[data-rep="مندوب الجنوب"] [data-testid="rep-commission"]').innerText()).includes('2,000'), 'on the profit instead: 5% of 40,000 = 2,000');

  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="reps-list"]');
  await p.click('[data-testid="rep-code"]');
  ok((await p.getByTestId('rep-code-box').innerText()).includes('مفعّلاً برمز شركتك'), 'the sign-in code needs a computer activated with the company\'s code');
  await p.goto(B + '/reps'); await p.waitForTimeout(1500);
  ok(await p.getByTestId('reps-error').count() === 1, 'orders: online only for a company with its code');
  await p.goto(B + '/mandoob'); await p.waitForSelector('[data-testid="mandoob-login"]', { timeout: 20000 });
  await p.fill('input[aria-label="رمز المندوب"]', 'bm9wZQ'); await p.click('[data-testid="mandoob-signin"]');
  await p.waitForSelector('[data-testid="mandoob-error"]', { timeout: 15000 });
  ok(true, 'the rep window refuses a code it cannot open');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
