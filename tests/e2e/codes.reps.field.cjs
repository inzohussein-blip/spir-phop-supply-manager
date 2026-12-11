// «الميدان»: the station plans a rep's week (with a monthly target and a bonus rate after it); the
// phone sees today's labs and logs a visit (with its place, when allowed), sees stock and promotions,
// a lab's statement, takes a payment and reports a fault; the station confirms them (a receipt in the
// rep's name, a ticket on the device), rejects an order with a reason the rep reads; the commission
// takes the returns off and moves to the bonus rate; «الأداء» counts the visit.
const { B, OWNER, ok, launch, done, kv, kvPut, sellTo } = require('./lib.cjs');
const { PG, freshDb, waitFor } = require('./pgfake.cjs');
const HDR = { 'x-forwarded-for': '10.20.30.49' };
const TAG = Date.now().toString(36);
const DAYS = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

(async () => {
  if (!PG) { console.log('SKIP codes.reps.field.cjs — set E2E_PG_URL'); ok(!process.env.CI, 'E2E_PG_URL is set in CI'); return done(); }
  const db = await freshDb('repsfield');
  const b = await launch();
  const errs = [];
  const o = await (await b.newContext({ extraHTTPHeaders: HDR })).newPage();
  await o.goto(B + '/license');
  const api = (body) => o.evaluate(async (body) => (await fetch('/api/license/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json(), body);
  ok((await api({ op: 'login', password: OWNER })).ok === true, 'owner signs in');
  const c = await api({ op: 'create', lab: 'شركة الميدان ' + TAG, days: 30 });
  ok((await api({ op: 'admin_db_set', id: c.row.id, conn: db.url, first: { username: 'admin', password: 'field-pass-1' } })).ok, 'the company links its own database');

  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, extraHTTPHeaders: HDR });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`station ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('نفد من المخزن') : d.accept()));
  await p.goto(B + '/welcome'); await p.waitForSelector('input[aria-label="رمز الشركة"]', { timeout: 20000 });
  await p.fill('input[aria-label="رمز الشركة"]', c.code); await p.click('button:has-text("تفعيل")'); await p.waitForTimeout(1500);
  const LAB = `مختبر الميدان ${TAG}`, REP = 'مندوب الرصافة';
  await sellTo(p, LAB);

  // Seed: the sale is the rep's, 20,000 of it came back; the lab has a device; Test Kit has a promotion.
  const today = await p.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const sales = await kv(p, 'station.sales.v1');
  await kvPut(p, 'station.sales.v1', sales.map((s) => (s.lab_name === LAB ? { ...s, rep: REP } : s)));
  const sale = sales.find((s) => s.lab_name === LAB);
  await kvPut(p, 'station.returns.v1', [{ id: 'r-' + TAG, return_no: 1, return_ref: 'RET-1', sale_id: sale.id, sale_ref: '', refund: 'credit', note: null, lab_id: sale.lab_id, lab_name: LAB, date: today, lines: [], total: 20000, cost_total: 12000, created_at: Date.now() }]);
  await kvPut(p, 'station.units.v1', [{ id: 'u-' + TAG, lab_id: sale.lab_id, lab_name: LAB, model: 'Analyzer X', serial: 'SN-77', installed_on: today, service_months: 0, active: true }]);
  const kit = (await kv(p, 'station.items.v1')).find((i) => i.name === 'Test Kit');
  await kvPut(p, 'station.promos.v1', [{ id: 'pr-' + TAG, name: 'عرض الكتات', item_id: kit.id, buy: 5, free: 1, active: true }]);
  await kvPut(p, 'reps.settings.v1', { ...((await kv(p, 'reps.settings.v1')) || {}), allowLocation: true });

  // ── The rep: 10%, a target of 50,000, 15% after it ──
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="rep-form"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم المندوب"]', REP); await p.fill('input[aria-label="عمولة المندوب"]', '10');
  await p.fill('input[aria-label="هدف المندوب"]', '50000'); await p.fill('input[aria-label="عمولة بعد الهدف"]', '15');
  await p.check(`input[aria-label="مختبر ${LAB}"]`); await p.click('[data-testid="rep-save"]'); await p.waitForTimeout(400);
  const rep = (await kv(p, 'reps.list.v1')).find((r) => r.name === REP);
  ok(rep?.target === 50000 && rep?.bonusRate === 15, 'the rep\'s target and bonus rate saved');

  // ── The commission: 100,000 − 20,000 back = 80,000 ≥ 50,000 → 15% = 12,000 ──
  await p.goto(B + '/reps/commissions'); await p.waitForSelector('[data-testid="reps-commissions"]', { timeout: 20000 });
  const crow = p.locator(`[data-testid="reps-commissions"] tr[data-rep="${REP}"]`);
  ok((await crow.getByTestId('rep-returns').innerText()).includes('20,000') && (await crow.getByTestId('rep-rate').innerText()).includes('15%') && (await crow.getByTestId('rep-commission').innerText()).includes('12,000'),
    `commission: returns off, the bonus rate after the target (${(await crow.innerText()).replace(/\s+/g, ' ')})`);

  // ── The week's plan: today for LAB, then publish ──
  const day = await p.evaluate(() => (new Date().getDay() + 1) % 7);
  await p.goto(B + '/reps/field'); await p.waitForSelector('[data-testid="visit-plan"]', { timeout: 20000 });
  await p.check(`input[aria-label="${LAB} يوم ${DAYS[day]}"]`); await p.waitForTimeout(300);
  ok(((await kv(p, 'reps.list.v1')).find((r) => r.name === REP).plan?.[sale.lab_id] || []).includes(day), 'the plan: LAB on today');
  await p.click('[data-testid="field-publish"]');
  ok(!!(await waitFor(async () => (await p.getByTestId('field-msg').innerText().catch(() => '')).includes('نُشرت'), 15000)), 'published from «الميدان»');
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="reps-list"]');
  await p.click('[data-testid="rep-code"]'); await p.waitForSelector('[data-testid="rep-code-text"]', { timeout: 15000 });
  const code = (await p.getByTestId('rep-code-text').innerText()).trim();

  // ── The phone: today's visit, with its place ──
  const pctx = await b.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: HDR, permissions: ['geolocation'], geolocation: { latitude: 33.31234, longitude: 44.36612 } });
  const phone = await pctx.newPage(); phone.on('pageerror', (e) => errs.push(`phone ${e.message.slice(0, 140)}`));
  await phone.goto(B + '/mandoob?c=' + encodeURIComponent(code)); await phone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  await phone.goto(B + '/mandoob/visits'); await phone.waitForSelector('[data-testid="visits-today"]', { timeout: 20000 });
  const card = phone.locator(`[data-testid="visits-today"] li[data-lab="${LAB}"]`);
  ok(await card.count() === 1, 'today\'s plan on the phone');
  await card.getByTestId('visit-open').click();
  await phone.fill('textarea[aria-label="ملاحظة الزيارة"]', 'طلبوا عرضاً على الكتات');
  await phone.check('input[aria-label="إرسال موقعي"]');
  await card.getByTestId('visit-save').click();
  await phone.waitForSelector('[data-testid="visit-msg"]', { timeout: 15000 });
  ok(await card.getByTestId('visit-done-today').count() === 1, 'the visit logged («زُرت اليوم»)');

  // ── Stock and promotion on the order page; the target on the commission ──
  await phone.goto(B + '/mandoob'); await phone.waitForSelector('[data-testid="mandoob-lab"]', { timeout: 20000 });
  await phone.selectOption('[data-testid="mandoob-lab"]', { label: LAB });
  const item = phone.locator('[data-testid="mandoob-items"] li[data-item="Test Kit"]');
  ok(['ok', 'low'].includes(await item.getByTestId('item-stock').getAttribute('data-stock')) && (await item.getByTestId('item-promo').innerText()).includes('5 + 1'), 'the item: in stock, with its promotion (5 + 1)');
  await phone.goto(B + '/mandoob/commission'); await phone.waitForSelector('[data-testid="mandoob-commission"]', { timeout: 20000 });
  const comm = await phone.getByTestId('mandoob-commission').innerText();
  ok(comm.includes('12,000') && (await phone.getByTestId('mandoob-target').innerText()).includes('بلغت الهدف'), 'the phone: 12,000 at 15%, the target reached');

  // ── A lab's statement, a payment taken, a fault reported ──
  await phone.goto(B + '/mandoob/labs'); await phone.waitForSelector('[data-testid="labs-pick"]', { timeout: 20000 });
  await phone.selectOption('[data-testid="labs-pick"]', { label: LAB });
  await phone.waitForSelector('[data-testid="lab-statement"]');
  const wa = await phone.getByTestId('lab-whatsapp').getAttribute('href').catch(() => '');
  ok(wa.startsWith('https://wa.me/9647701112233') && decodeURIComponent(wa).includes('كشف حساب'), 'the statement goes on WhatsApp to the lab\'s phone');
  await phone.getByTestId('labs-tab-pay').click();
  await phone.fill('input[aria-label="المبلغ المستلم"]', '25000'); await phone.getByTestId('pay-send').click();
  await phone.waitForSelector('[data-testid="labs-msg"]', { timeout: 15000 });
  await phone.getByTestId('labs-tab-ticket').click();
  await phone.selectOption('select[aria-label="الجهاز"]', { index: 1 });
  await phone.getByTestId('ticket-send').click();
  ok((await phone.getByTestId('labs-error').innerText().catch(() => '')).includes('وصف العطل'), 'a fault needs its description');
  await phone.fill('textarea[aria-label="وصف العطل"]', 'لا يقرأ العينات'); await phone.check('input[aria-label="عاجل"]');
  await phone.getByTestId('ticket-send').click();
  await phone.waitForSelector('[data-testid="labs-msg"]', { timeout: 15000 });
  ok(await phone.locator('[data-testid="lab-events"] li[data-status="new"]').count() === 2, 'the payment and the fault wait for the company');

  // ── An order rejected with a reason ──
  await phone.goto(B + '/mandoob'); await phone.waitForSelector('[data-testid="mandoob-lab"]', { timeout: 20000 });
  await phone.selectOption('[data-testid="mandoob-lab"]', { label: LAB });
  await phone.locator('[data-testid="mandoob-items"] li[data-item="Test Kit"] button[aria-label="إضافة Test Kit"]').click();
  await phone.click('[data-testid="mandoob-send"]'); await phone.waitForSelector('[data-testid="mandoob-sent"]', { timeout: 15000 });

  // ── The station confirms ──
  await p.goto(B + '/reps/field'); await p.waitForSelector('[data-testid="field-refresh"]', { timeout: 20000 });
  await p.click('[data-testid="field-refresh"]');
  const vrow = p.locator('[data-testid="visits-log"] tr[data-event]').first();
  await vrow.waitFor({ timeout: 15000 });
  ok((await vrow.innerText()).includes('طلبوا عرضاً') && (await vrow.innerText()).includes('33.31234'), 'the visit at the station, with its note and place');
  await p.click('[data-testid="field-tab-payments"]');
  await p.locator('[data-testid="payments-log"] [data-testid="payment-confirm"]').first().click();
  await waitFor(async () => ((await kv(p, 'station.payments.v1')) || []).some((x) => x.rep === REP && x.amount === 25000), 15000);
  ok(((await kv(p, 'station.payments.v1')) || []).some((x) => x.rep === REP && x.amount === 25000 && x.lab_name === LAB), 'confirmed: a 25,000 receipt in the rep\'s name');
  await p.click('[data-testid="field-tab-tickets"]');
  await p.locator('[data-testid="tickets-log"] [data-testid="ticket-confirm"]').first().click();
  await waitFor(async () => ((await kv(p, 'station.tickets.v1')) || []).length === 1, 15000);
  const tk = ((await kv(p, 'station.tickets.v1')) || [])[0];
  ok(tk?.unit_id === 'u-' + TAG && tk.urgent === true && tk.problem.includes('لا يقرأ العينات'), 'confirmed: an urgent ticket on the device');
  await p.goto(B + '/reps'); await p.waitForSelector('[data-testid="reps-refresh"]');
  await p.click('[data-testid="reps-refresh"]');
  const orow = p.locator(`[data-testid="reps-orders"] li[data-order="${LAB}"]`).first();
  await orow.waitFor({ timeout: 15000 });
  await orow.getByTestId('order-reject').click(); await p.waitForTimeout(800);

  // ── The phone reads it all back ──
  await phone.goto(B + '/mandoob/orders'); await phone.waitForSelector('[data-testid="mandoob-orders"]', { timeout: 20000 });
  ok(!!(await waitFor(async () => (await phone.getByTestId('mandoob-order-reason').first().innerText().catch(() => '')).includes('نفد من المخزن'), 15000)), 'the rep reads why the order was rejected');
  await phone.goto(B + '/mandoob/labs'); await phone.waitForSelector('[data-testid="labs-pick"]', { timeout: 20000 });
  await phone.selectOption('[data-testid="labs-pick"]', { label: LAB });
  ok(!!(await waitFor(async () => (await phone.locator('[data-testid="lab-events"] li[data-status="confirmed"]').count()) === 2, 15000)), 'the payment and the fault: confirmed, with their references');

  // ── «الأداء» ──
  await p.goto(B + '/reps/performance'); await p.waitForSelector(`[data-testid="perf-card"][data-rep="${REP}"]`, { timeout: 20000 });
  const perf = p.locator(`[data-testid="perf-card"][data-rep="${REP}"]`);
  await waitFor(async () => (await perf.getByTestId('perf-visits').innerText()) === '1', 15000);
  ok((await perf.getByTestId('perf-visits').innerText()) === '1' && (await perf.getByTestId('perf-collected').innerText()).includes('125,000') && (await perf.getByTestId('perf-target').innerText()).includes('100%'),
    `performance: 1 visit, 125,000 collected (the cash invoice + the 25,000 receipt), the target at 100% (${(await perf.innerText()).replace(/\s+/g, ' ')})`);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  await db.drop().catch(() => {});
  done();
})().catch((e) => { console.error(e); process.exit(1); });
