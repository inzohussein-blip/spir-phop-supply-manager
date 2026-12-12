// «محطة المندوبين والتوصيل» ↔ «مندوب» online: the company (its code, its own database) publishes its rep; the
// rep signs in on a phone with the code, sees only their labs, sends an order; it reaches the
// company's station, becomes a quotation at the sales station, and the rep sees its state and
// their commission. A wrong or renewed code gets nothing.
const { B, OWNER, ok, launch, done, kv, kvPut, sellTo } = require('./lib.cjs');
const { PG, freshDb, waitFor } = require('./pgfake.cjs');
const HDR = { 'x-forwarded-for': '10.20.30.48' };
const TAG = Date.now().toString(36);

(async () => {
  if (!PG) { console.log('SKIP codes.reps.cjs — set E2E_PG_URL'); ok(!process.env.CI, 'E2E_PG_URL is set in CI'); return done(); }
  const db = await freshDb('repsdb');
  const b = await launch();
  const errs = [];
  const o = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await o.goto(B + '/license');
  const api = (body) => o.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  ok((await api({ op: 'login', password: OWNER })).ok === true, 'owner signs in');
  const c = await api({ op: 'create', lab: 'شركة المندوبين ' + TAG, days: 30 });
  ok((await api({ op: 'admin_db_set', id: c.row.id, conn: db.url, first: { username: 'admin', password: 'reps-pass-1' } })).ok, 'the company links its own database');

  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, extraHTTPHeaders: HDR });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`station ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await p.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
  await p.fill('input[aria-label="رمز الشركة"]', c.code); await p.click('button:has-text("تفعيل")'); await p.waitForTimeout(1500);
  const LAB = `زبون المندوب ${TAG}`, OTHER = `زبون آخر ${TAG}`;
  await sellTo(p, LAB); await sellTo(p, OTHER);

  // ── The station: a rep for LAB only, 10% ──
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="rep-form"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب الكرخ'); await p.fill('input[aria-label="عمولة المندوب"]', '10');
  await p.check(`input[aria-label="زبون ${LAB}"]`); await p.click('[data-testid="rep-save"]'); await p.waitForTimeout(400);
  const sales = await kv(p, 'station.sales.v1');
  await kvPut(p, 'station.sales.v1', sales.map((s) => (s.lab_name === LAB ? { ...s, rep: 'مندوب الكرخ' } : s)));
  await p.goto(B + '/reps'); await p.waitForSelector('[data-testid="reps-publish"]', { timeout: 20000 });
  await p.click('[data-testid="reps-publish"]');
  ok(!!(await waitFor(async () => (await p.getByTestId('reps-online').innerText()).includes('نُشرت'), 15000)), 'published to the company\'s database');
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="reps-list"]');
  await p.click('[data-testid="rep-code"]'); await p.waitForSelector('[data-testid="rep-code-text"]', { timeout: 15000 });
  const code = (await p.getByTestId('rep-code-text').innerText()).trim();
  ok(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(code), `the rep's sign-in code, short like a company code (${code})`);

  // ── The rep's phone (not activated with any code) ──
  const phone = await (await b.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: HDR })).newPage();
  phone.on('pageerror', (e) => errs.push(`phone ${e.message.slice(0, 140)}`));
  await phone.goto(B + '/mandoob?c=' + encodeURIComponent(code));
  await phone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  ok((await phone.getByTestId('mandoob-name').innerText()).includes('مندوب الكرخ'), 'the rep is in, by the link');
  const labs = await phone.locator('[data-testid="mandoob-lab"] option').allInnerTexts();
  ok(labs.includes(LAB) && !labs.includes(OTHER), 'only the rep\'s own lab');
  // The window's own pages (its side menu opens from the top bar on a phone).
  await phone.click('button[aria-label="فتح القائمة"]'); await phone.click('aside a[href="/mandoob/commission"]');
  await phone.waitForSelector('[data-testid="mandoob-commission"]');
  ok((await phone.getByTestId('mandoob-commission').innerText()).includes('10,000'), 'their commission this month: 10% of 100,000');
  await phone.goto(B + '/mandoob'); await phone.waitForSelector('[data-testid="mandoob-lab"]', { timeout: 20000 });
  await phone.selectOption('[data-testid="mandoob-lab"]', { label: LAB });
  await phone.locator('[data-testid="mandoob-items"] li[data-item="Test Kit"] button[aria-label="إضافة Test Kit"]').click();
  await phone.fill('input[aria-label="كمية Test Kit"]', '3');
  ok((await phone.getByTestId('mandoob-total').innerText()).includes('300,000'), 'the order: 3 × 100,000');
  await phone.click('[data-testid="mandoob-send"]'); await phone.waitForSelector('[data-testid="mandoob-sent"]', { timeout: 15000 });
  ok(true, 'sent to the company');

  // ── It reaches the station, becomes a quotation ──
  await p.goto(B + '/reps'); await p.waitForSelector('[data-testid="reps-refresh"]');
  await p.click('[data-testid="reps-refresh"]');
  const row = p.locator(`[data-testid="reps-orders"] li[data-order="${LAB}"]`).first();
  await row.waitFor({ timeout: 15000 });
  ok((await row.innerText()).includes('مندوب الكرخ') && (await row.innerText()).includes('300,000'), 'the order reached «محطة المندوبين والتوصيل»');
  await row.getByTestId('order-accept').click();
  await waitFor(async () => (await row.getByTestId('order-status').innerText()).includes('عرض سعر'), 15000);
  const quotes = (await kv(p, 'station.quotes.v1')) || [];
  ok(quotes.some((q) => q.origin === 'rep' && q.rep === 'مندوب الكرخ' && q.lab_name === LAB && q.net_total === 300000), 'accepted: an open quotation at the sales station, the rep\'s');
  await phone.goto(B + '/mandoob/orders'); await phone.waitForSelector('[data-testid="mandoob-orders"]', { timeout: 20000 });
  await waitFor(async () => (await phone.locator('[data-testid="mandoob-order-status"]').first().innerText().catch(() => '')).includes('قيد التجهيز'), 15000);
  ok((await phone.locator('[data-testid="mandoob-order-status"]').first().innerText()).includes('قيد التجهيز'), 'the rep sees it being prepared');
  await phone.goto(B + '/mandoob/settings#reset');
  ok(await phone.getByTestId('settings-reset').waitFor({ timeout: 15000 }).then(() => true, () => false), 'the rep\'s window can put its look back to default (the sign-in stays)');

  // ── Codes that get nothing ──
  const post = (body) => phone.evaluate(async (body) => { const r = await fetch('/api/rep', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.status; }, body);
  const other = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A');
  ok((await post({ op: 'me', code: other })) === 403 && (await post({ op: 'me', code: 'ABCD-EFGH-JKMN' })) === 403, 'a wrong code gets nothing');
  ok((await post({ op: 'me', code: code.toLowerCase().replace(/-/g, ' ') })) === 200, 'typed in small letters or with spaces, the code still opens');
  // Typed in the window (no link): like a company code.
  const typedPhone = await (await b.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: HDR })).newPage();
  await typedPhone.goto(B + '/mandoob'); await typedPhone.waitForSelector('input[aria-label="رمز المندوب"]', { timeout: 20000 });
  await typedPhone.fill('input[aria-label="رمز المندوب"]', code); await typedPhone.click('[data-testid="mandoob-signin"]');
  await typedPhone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  ok((await typedPhone.getByTestId('mandoob-name').innerText()).includes('مندوب الكرخ'), 'the rep is in, by the typed code');
  const station = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await station.goto(B + '/mandoob');
  ok((await station.evaluate(async () => (await fetch('/api/rep-admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'orders' }) })).status)) === 403, 'the station\'s side needs the company\'s signed license');
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="reps-list"]');
  await p.click('[data-testid="rep-code"]'); await p.waitForSelector('[data-testid="rep-code-text"]');
  await p.click('button:has-text("رمز جديد")'); await p.waitForTimeout(600);
  await p.goto(B + '/reps'); await p.click('[data-testid="reps-publish"]'); await p.waitForTimeout(1500);
  ok((await post({ op: 'me', code })) === 403, 'a renewed code: the old one stops after publishing');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  await db.drop().catch(() => {});
  done();
})().catch((e) => { console.error(e); process.exit(1); });
