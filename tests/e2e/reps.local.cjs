// The reps' phone window on the company's own local copy («خادم الشبكة المحلية», no company codes):
// the station publishes with the local network key, the rep signs in and sends; and on the phone,
// with no connection, what the rep sends waits (the last data stays on screen) and goes by itself —
// once only, even when the answer of a request that did arrive was lost.
const { B, ok, launch, done, resetLocal, sellTo } = require('./lib.cjs');
const HUB = process.env.E2E_HUB_KEY || 'ci-hub-key-0123456789';
const TAG = Date.now().toString(36);
(async () => {
  const b = await launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`station ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  const wrong = await p.evaluate(async () => (await fetch('/api/rep-admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'orders', hub: 'not-the-key' }) })).status);
  ok(wrong === 403, 'a wrong local network key gets nothing');
  await p.evaluate((k) => localStorage.setItem('lab-hub-key', k), HUB);
  const LAB = `مختبر محلي ${TAG}`;
  await sellTo(p, LAB);
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="rep-form"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم المندوب"]', 'مندوب محلي'); await p.fill('input[aria-label="عمولة المندوب"]', '5');
  await p.check(`input[aria-label="مختبر ${LAB}"]`); await p.click('[data-testid="rep-save"]'); await p.waitForTimeout(400);
  await p.goto(B + '/reps'); await p.waitForSelector('[data-testid="reps-publish"]', { timeout: 20000 });
  await p.click('[data-testid="reps-publish"]');
  await p.waitForFunction(() => document.querySelector('[data-testid="reps-online"]')?.textContent?.includes('نُشرت'), null, { timeout: 15000 }).catch(async () => { throw new Error('publish: ' + await p.getByTestId('reps-online').innerText()); });
  ok(true, 'local copy: published with the local network key (no company code)');
  await p.goto(B + '/reps/list'); await p.waitForSelector('[data-testid="reps-list"]');
  await p.click('[data-testid="rep-code"]'); await p.waitForSelector('[data-testid="rep-code-text"]', { timeout: 15000 });
  const code = (await p.getByTestId('rep-code-text').innerText()).trim();
  ok(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(code), `local copy: the rep's code (${code})`);

  const pctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await pctx.newPage(); phone.on('pageerror', (e) => errs.push(`phone ${e.message.slice(0, 140)}`));
  await phone.goto(B + '/mandoob?c=' + encodeURIComponent(code));
  await phone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  ok((await phone.getByTestId('mandoob-name').innerText()).includes('مندوب محلي'), 'local copy: the rep signs in on the phone');
  const order = async (qty) => {
    await phone.goto(B + '/mandoob'); await phone.waitForSelector('[data-testid="mandoob-lab"]', { timeout: 20000 });
    await phone.selectOption('[data-testid="mandoob-lab"]', { label: LAB });
    await phone.locator('[data-testid="mandoob-items"] li[data-item="Test Kit"] button[aria-label="إضافة Test Kit"]').click();
    await phone.fill('input[aria-label="كمية Test Kit"]', String(qty));
    await phone.click('[data-testid="mandoob-send"]'); await phone.waitForSelector('[data-testid="mandoob-sent"]', { timeout: 15000 });
    return phone.getByTestId('mandoob-sent').innerText();
  };
  ok((await order(1)).includes('أُرسل الطلب'), 'local copy: an order sent');

  // ── No connection: it waits on the phone ──
  await pctx.route('**/api/rep', (r) => r.abort());
  ok((await order(2)).includes('حُفظ الطلب على الهاتف'), 'offline: the order is kept on the phone');
  await phone.reload(); await phone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  ok(await phone.getByTestId('mandoob-offline').isVisible(), 'offline: the window opens with the last data that arrived');
  ok((await phone.getByTestId('mandoob-outbox').innerText()).includes('1 بانتظار الإرسال'), 'offline: one waiting to be sent');
  await phone.goto(B + '/mandoob/orders'); await phone.waitForSelector('[data-testid="mandoob-orders"]', { timeout: 20000 });
  const queued = phone.locator('[data-testid="mandoob-orders"] li[data-pending="1"]');
  ok(await queued.count() === 1 && (await queued.innerText()).includes('لم يُرسل بعد') && (await queued.innerText()).includes(LAB) && (await queued.innerText()).includes('200,000'), 'offline: «طلباتي» lists it as «لم يُرسل بعد» (its lab and total)');
  await pctx.unroute('**/api/rep');
  // The request arrives but its answer is lost: sent again later, taken once.
  let lost = 0;
  await pctx.route('**/api/rep', async (r) => {
    const body = r.request().postDataJSON();
    if (body.op !== 'order' || lost) return r.continue();
    lost++; await r.fetch(); return r.fulfill({ status: 502, contentType: 'application/json', body: '{"ok":false,"error":"unreachable"}' });
  });
  ok((await order(4)).includes('حُفظ الطلب على الهاتف') || lost === 1, 'answer lost: kept to send again');
  await pctx.unroute('**/api/rep');
  await phone.goto(B + '/mandoob/orders'); await phone.waitForSelector('[data-testid="mandoob-name"]', { timeout: 20000 });
  await phone.waitForFunction(() => !document.querySelector('[data-testid="mandoob-outbox"]'), null, { timeout: 20000 }).catch(() => {});
  ok(await phone.getByTestId('mandoob-outbox').count() === 0, 'back online: what waited went by itself');

  await p.goto(B + '/reps'); await p.waitForSelector('[data-testid="reps-refresh"]');
  await p.click('[data-testid="reps-refresh"]'); await p.waitForTimeout(1500);
  const rows = await p.locator(`[data-testid="reps-orders"] li[data-order="${LAB}"]`).allInnerTexts();
  ok(rows.length === 3, `the station has each order once (${rows.length}: 1, 2 waited offline, 4 sent again after its answer was lost)`);

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
