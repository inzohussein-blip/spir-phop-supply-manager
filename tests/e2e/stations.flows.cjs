// Sales, letters, purchasing and staff: a record is saved, survives a reload, and comes back
// from a backup restored in a clean browser.
const { B, ok, launch, done, kv, resetLocal, sellTo, saleLabs } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const errs = [];
  const fresh = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
    await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
    return p;
  };
  const p = await fresh();
  const backup = async (path, button) => {
    await p.goto(B + path); await p.waitForTimeout(1200);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click(`button:has-text("${button}")`)]);
    return dl.path();
  };
  const restore = async (path, file, input = 'input[type=file][accept*="json"]') => {
    const q = await fresh();
    await q.goto(B + path); await q.waitForTimeout(1200);
    await q.setInputFiles(input, file); await q.waitForTimeout(2500);
    return q;
  };

  // ── Purchasing ──
  await p.goto(B + '/store'); await p.waitForSelector('[data-testid="purchase-form"]', { timeout: 20000 });
  await p.fill('input[aria-label="اسم المورّد"]', 'مورّد الفحص');
  await p.fill('input[aria-label="مادة السطر 1"]', 'كاشف الفحص'); await p.fill('input[aria-label="عدد السطر 1"]', '3'); await p.fill('input[aria-label="سعر السطر 1"]', '25000');
  await p.click('[data-testid="purchase-save"]'); await p.waitForTimeout(800);
  await p.reload(); await p.waitForTimeout(1500);
  ok((await p.locator('body').innerText()).includes('مورّد الفحص'), 'purchasing: purchase saved and kept after reload');
  const purFile = await backup('/store/settings', 'تصدير نسخة');
  const q1 = await restore('/store/settings', purFile);
  ok(((await kv(q1, 'purchasing.purchases.v1')) || []).length === 1, 'purchasing: backup restores the purchase');

  // ── Staff (roster) ──
  await p.goto(B + '/roster/staff'); await p.waitForSelector('label:has-text("الاسم") input', { timeout: 20000 });
  await p.fill('label:has-text("الاسم *") input', 'موظف الفحص'); await p.click('button:has-text("إضافة")'); await p.waitForTimeout(600);
  await p.reload(); await p.waitForTimeout(1500);
  ok((await p.locator('body').innerText()).includes('موظف الفحص'), 'staff: employee saved and kept after reload');
  const rosFile = await backup('/roster/settings#backup', 'تصدير نسخة احتياطية');
  const q2 = await restore('/roster/settings#backup', rosFile);
  ok(((await kv(q2, 'roster.staff.v1')) || []).some((s) => s.name === 'موظف الفحص'), 'staff: backup restores the employee');

  // ── Sales station ──
  await sellTo(p, 'مختبر النسخة الاحتياطية', { free: 1 });
  await p.reload(); await p.waitForTimeout(1500);
  ok((await saleLabs(p)).includes('مختبر النسخة الاحتياطية'), 'sales: sale saved and kept after reload');
  const salFile = await backup('/station/settings#data', 'تصدير نسخة احتياطية');
  const q3 = await restore('/station/settings#data', salFile, 'input[aria-label="ملف النسخة الاحتياطية"]');
  ok((await saleLabs(q3)).includes('مختبر النسخة الاحتياطية') && ((await kv(q3, 'station.items.v1')) || []).some((i) => i.name === 'Test Kit') && ((await kv(q3, 'station.items.v1')) || []).some((i) => i.name === 'كاشف الفحص'), 'sales: backup restores the sale, the lab and the items (with the one bought in purchasing — the stock is shared)');

  // ── Authorization letters ──
  await p.goto(B + '/station/letters/new'); await p.waitForSelector('[data-testid="letter-form"]', { timeout: 20000 });
  await p.fill('[data-testid="letter-form"] input[name=recipient]', 'مذخر الفحص');
  await p.fill('[data-testid="letter-form"] input[name=authorized_name]', 'مخوّل الفحص');
  await p.click('[data-testid="letter-form"] button:has-text("حفظ")'); await p.waitForURL(/\/letters\/view\//);
  await p.reload(); await p.waitForTimeout(1500);
  ok((await p.locator('#doc-sheet').innerText()).includes('مخوّل الفحص'), 'letters: letter saved and kept after reload');
  const letFile = await backup('/station/settings#letters', 'تصدير نسخة كتب التخويل');
  const q4 = await restore('/station/settings#letters', letFile, 'input[aria-label="ملف نسخة كتب التخويل"]');
  ok(((await kv(q4, 'letters.letters.v1')) || []).some((l) => l.authorized_name === 'مخوّل الفحص'), 'letters: backup restores the letter');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
