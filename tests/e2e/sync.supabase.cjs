// Company database through Supabase (linked from the station's settings, codes off): devices keep
// working on their own copy and exchange records — upload, «use the lab's data», merge, restore,
// deletions, the later change winning, work done offline — and wrong details are told plainly.
const { B, ok, launch, done, kv, resetLocal, sellTo, saleLabs } = require('./lib.cjs');
const { PG, freshDb, fakeSupabase, waitFor } = require('./pgfake.cjs');

(async () => {
  // Station sync is off unless the build has NEXT_PUBLIC_STATION_SYNC=1 (E2E_STATION_SYNC=1 here):
  // then the stations show no lab database window at all.
  if (process.env.E2E_STATION_SYNC !== '1') {
    const b = await launch(); const p = await b.newPage();
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    for (const st of ['station', 'store', 'roster']) {
      await p.goto(B + `/${st}/settings`); await p.waitForTimeout(1500);
      ok(await p.locator('[data-testid="sync-panel"]').count() === 0, `/${st}/settings: no lab database window (station sync off)`);
    }
    await b.close(); return done();
  }
  if (!PG) { console.log('SKIP sync.supabase.cjs — set E2E_PG_URL (a PostgreSQL the test may create databases in)'); ok(!process.env.CI, 'E2E_PG_URL is set in CI'); return done(); }
  const db = await freshDb('sbtest', { supabase: true });
  const empty = await freshDb('sbempty');
  const sb = await fakeSupabase(db.url, 3481);
  const sbNoTable = await fakeSupabase(empty.url, 3482);
  const b = await launch();
  const errs = [];

  const device = async (name, skew = 0) => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
    // A computer whose clock is wrong (skew ms): the sync corrects it with the site's clock.
    if (skew) await ctx.addInitScript((s) => { const n = Date.now; Date.now = () => n() + s; }, skew);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${name} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return { ctx, p };
  };
  const addVisit = (p, lab) => sellTo(p, lab);
  const names = saleLabs;
  const settings = async (p) => { await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="sync-panel"]', { timeout: 20000 }); };
  const link = async (p, { url = sb.url, password = sb.password } = {}) => {
    await p.fill('input[aria-label="Project URL"]', url); await p.fill('input[aria-label="anon key"]', sb.anon);
    await p.fill('input[aria-label="بريد مستخدم الشركة"]', sb.email); await p.fill('input[aria-label="كلمة مرور مستخدم الشركة"]', password);
    await p.click('[data-testid="sync-link-btn"]');
    return (await waitFor(async () => (await p.locator('[data-testid="sync-msg"]').count()) && p.locator('[data-testid="sync-msg"]').innerText(), 15000)) || '';
  };
  const synced = (p) => waitFor(async () => /آخر مزامنة: \d/.test(await p.locator('[data-testid="sync-state"]').innerText()) && !/بانتظار الإرسال/.test(await p.locator('[data-testid="sync-state"]').innerText()), 20000);
  const remoteNames = async () => (await db.query(`select data from lab_sync_records where coll = 'station.sales.v1' and not deleted`)).map((r) => r.data.lab_name);
  const syncNow = async (p) => { await settings(p); await p.click('button:has-text("مزامنة الآن")'); await synced(p); };

  // ── Device A: works alone, then links; wrong details are explained ──
  const A = await device('A');
  await addVisit(A.p, 'مختبر سوبابيس 1');
  await settings(A.p);
  ok((await A.p.locator('[data-testid="sync-panel"]').innerText()).includes('غير مربوط'), 'not linked: data on this device only');
  ok((await link(A.p, { password: 'wrong' })).includes('تعذّر الدخول'), 'wrong password → «تعذّر الدخول»');
  ok((await link(A.p, { url: sbNoTable.url })).includes('نفّذ سكربت الإعداد'), 'setup script not run → asks to run it');
  const m1 = await link(A.p);
  ok(m1.includes('تم الربط'), `A linked (${m1})`);
  ok(await synced(A.p), 'A: first sync done (empty lab database → this device uploads)');
  ok((await remoteNames()).includes('مختبر سوبابيس 1'), 'A\'s visit is in the lab database');
  ok((await db.query(`select count(*)::int as n from lab_sync_records where coll in ('station.labs.v1', 'station.items.v1', 'station.devices.v1')`))[0].n === 3, 'A\'s lab, item and device uploaded record by record');

  // ── Device B: has its own visit; merges ──
  const B2 = await device('B', -2 * 3600_000); // its clock is 2 hours behind
  await addVisit(B2.p, 'مختبر سوبابيس 2');
  await settings(B2.p);
  const m2 = await link(B2.p);
  ok(m2.includes('تم الربط') && /\d+ سجلاً/.test(m2), `B linked; told the lab database has records (${m2})`);
  await B2.p.waitForSelector('[data-testid="sync-join"]', { timeout: 15000 });
  ok(true, 'B is asked how to join (lab database not empty)');
  await B2.p.click('button:has-text("دمج بيانات هذا الجهاز معها")');
  await synced(B2.p);
  const bNames = await names(B2.p);
  ok(bNames.includes('مختبر سوبابيس 1') && bNames.includes('مختبر سوبابيس 2'), `merge: B has both sales (${bNames.join(' / ')})`);
  ok((await remoteNames()).includes('مختبر سوبابيس 2'), 'merge: B\'s visit reached the lab database');
  await syncNow(A.p);
  ok((await names(A.p)).includes('مختبر سوبابيس 2'), 'A received B\'s visit');

  // ── Device C: «use the lab's data», then restore its own ──
  const C = await device('C');
  await addVisit(C.p, 'مختبر الجهاز الثالث');
  await settings(C.p);
  await link(C.p);
  await C.p.waitForSelector('[data-testid="sync-join"]', { timeout: 15000 });
  await C.p.click('button:has-text("استخدام بيانات الشركة")');
  await synced(C.p);
  let cNames = await names(C.p);
  ok(cNames.includes('مختبر سوبابيس 1') && cNames.includes('مختبر سوبابيس 2') && !cNames.includes('مختبر الجهاز الثالث'), `replace: C shows the company's sales only (${cNames.join(' / ')})`);
  ok(!(await remoteNames()).includes('مختبر الجهاز الثالث'), 'replace: C\'s own visit was not sent to the lab');
  await C.p.click('button:has-text("استرجاع بيانات الجهاز قبل الربط")');
  await C.p.waitForTimeout(1500);
  cNames = await names(C.p);
  ok(cNames.length === 1 && cNames[0] === 'مختبر الجهاز الثالث', 'restore: C is back to its own data');
  ok((await C.p.locator('[data-testid="sync-panel"]').innerText()).includes('غير مربوط'), 'restore: C is unlinked');

  // ── A deletes a lab → gone on B ──
  const remoteLabs = async () => (await db.query(`select data from lab_sync_records where coll = 'station.labs.v1' and not deleted`)).map((r) => r.data.name);
  await A.p.goto(B + '/station/labs'); await A.p.waitForSelector('td:has-text("مختبر سوبابيس 2")', { timeout: 15000 });
  await A.p.locator('tr:has-text("مختبر سوبابيس 2")').getByRole('button', { name: 'حذف' }).click(); await A.p.waitForTimeout(600);
  await syncNow(A.p);
  ok(!(await remoteLabs()).includes('مختبر سوبابيس 2'), 'deletion reached the company database');
  await syncNow(B2.p);
  ok(!((await kv(B2.p, 'station.labs.v1')) || []).some((l) => l.name === 'مختبر سوبابيس 2'), 'B no longer has the deleted lab (its invoices keep the name)');
  ok((await names(B2.p)).includes('مختبر سوبابيس 2'), 'the invoice made for it is still there');

  // ── Both offline change the lab name; the later change wins everywhere ──
  const setName = async (p, name) => {
    await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="set-company"]', { timeout: 15000 });
    await p.fill('[data-testid="set-company"]', name); await p.locator('[data-testid="set-company"]').blur(); await p.waitForTimeout(400);
  };
  await A.ctx.setOffline(true); await B2.ctx.setOffline(true);
  await setName(A.p, 'مختبر أ (قديم)');
  await A.p.waitForTimeout(300);
  await setName(B2.p, 'مختبر ب (أحدث)');
  ok(/بانتظار الإرسال/.test(await B2.p.locator('[data-testid="sync-state"]').innerText()), 'offline: the change waits to be sent (the station keeps working)');
  ok(await B2.p.locator('[data-testid="sync-clock"]').count() === 1, 'B is told its clock is off (and that sync corrects it)');
  await A.ctx.setOffline(false); await B2.ctx.setOffline(false);
  await syncNow(A.p); await syncNow(B2.p); await syncNow(A.p);
  const la = (await kv(A.p, 'station.settings.v1'))?.companyName, lb = (await kv(B2.p, 'station.settings.v1'))?.companyName;
  ok(la === 'مختبر ب (أحدث)' && lb === 'مختبر ب (أحدث)', `the later change wins on both — even from B, whose clock is 2 hours behind (${la} / ${lb})`);

  // ── Records stay text only; the logo travels as its own picture record («مزامنة الصور») ──
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await A.p.goto(B + '/station/settings'); await A.p.waitForSelector('[data-testid="set-company"]', { timeout: 15000 });
  await A.p.setInputFiles('input[type=file][aria-label="شعار الشركة"]', { name: 'logo.png', mimeType: 'image/png', buffer: png }); await A.p.waitForTimeout(600);
  ok(String((await kv(A.p, 'station.settings.v1'))?.logo).startsWith('data:image'), 'A has its logo');
  await syncNow(A.p);
  const remoteSettings = (await db.query(`select data from lab_sync_records where coll = 'station.settings.v1'`))[0]?.data;
  ok(!!remoteSettings && !JSON.stringify(remoteSettings).includes('data:'), 'the settings record stays text only (no data URL)');
  ok((await db.query(`select count(*)::int as n from lab_sync_records where coll = 'station.media.v1' and id = 'setting.logo'`))[0].n === 1, 'the logo went as a picture record');
  await setName(B2.p, 'مختبر ب (بعد الشعار)');
  await syncNow(B2.p); await syncNow(A.p);
  const sa = await kv(A.p, 'station.settings.v1'), sbs = await kv(B2.p, 'station.settings.v1');
  ok(sa?.companyName === 'مختبر ب (بعد الشعار)' && String(sa?.logo).startsWith('data:image'), 'A received B\'s text change and kept its own logo');
  ok(String(sbs?.logo ?? '').startsWith('data:image'), 'B received A\'s logo (picture sync)');

  // ── Work done offline arrives later; the other device is told ──
  await B2.ctx.setOffline(true);
  await addVisit(B2.p, 'مختبر بدون إنترنت');
  ok((await names(B2.p)).includes('مختبر بدون إنترنت'), 'offline: sale saved on the device');
  await B2.ctx.setOffline(false);
  await syncNow(B2.p);
  ok((await remoteNames()).includes('مختبر بدون إنترنت'), 'back online: the sale reached the company database');
  await settings(A.p); await A.p.click('button:has-text("مزامنة الآن")');
  ok(!!(await waitFor(() => A.p.locator('[data-testid="sync-arrived"]').count(), 15000)), 'A is told updates arrived from the other devices');
  await A.p.click('[data-testid="sync-arrived"] button:has-text("عرضها")');
  ok((await names(A.p)).includes('مختبر بدون إنترنت'), 'A has the sale made offline on B');

  ok(sb.calls.signIn <= 12, `devices keep their sign-in (${sb.calls.signIn} sign-ins)`);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close(); await sb.close(); await sbNoTable.close(); await db.drop(); await empty.drop();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
