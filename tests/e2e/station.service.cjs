// After-sales and team features: the labs' devices (warranty, maintenance due, fault reports, the
// device card), when each lab will need its reagents again, the rep's phone order reaching the
// station, and staff sign-in with permissions and the activity log — each switched from Settings.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo, boardSale, nav } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 950 } });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`)); p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الخدمة');
  const lab = (await kv(p, 'station.labs.v1'))[0];
  const ymdAgo = (days) => new Date(Date.now() - days * 86400000).toLocaleDateString('en-CA');

  // ── A device at the lab: warranty and maintenance every 6 months ──
  await nav(p, '/guide/service'); await p.waitForSelector('[data-testid="unit-new"]');
  await p.click('[data-testid="unit-new"]');
  await p.selectOption('select[aria-label="مختبر الجهاز"]', lab.id);
  await p.fill('input[aria-label="اسم الجهاز"]', 'Mindray BS-240');
  await p.fill('input[aria-label="الرقم التسلسلي"]', 'SN-7788');
  await p.click('[data-testid="unit-save"]'); await p.waitForSelector('[data-testid="unit-record"]');
  let unit = (await kv(p, 'station.units.v1'))[0];
  ok(unit && unit.serial === 'SN-7788' && unit.service_months === 6 && unit.warranty_until > unit.installed_on, 'device registered with the default warranty (12 months) and maintenance (6 months)');
  ok((await kv(p, 'station.visits.v1')).some((v) => v.kind === 'install'), 'its installation is the first visit');

  // Installed 7 months ago → maintenance late.
  await kvPut(p, 'station.units.v1', [{ ...unit, installed_on: ymdAgo(213) }]);
  await kvPut(p, 'station.visits.v1', (await kv(p, 'station.visits.v1')).map((v) => ({ ...v, date: ymdAgo(213) })));
  await p.goto(B + '/guide/service'); await p.waitForSelector('[data-testid="units-list"]');
  ok((await p.locator('aside a[href="/guide/service"]').innerText()).includes('1'), 'the side menu (in «الأجهزة والصيانة») counts the maintenance due');
  await p.click('[data-testid="service-tab-due"]');
  ok((await p.getByTestId('service-due').innerText()).includes('متأخرة'), 'the maintenance is listed as late');
  await p.click('[data-testid="service-done"]'); await p.waitForTimeout(400);
  const next = new Date(); next.setMonth(next.getMonth() + 6);
  await p.click('[data-testid="service-tab-units"]');
  ok((await p.getByTestId('unit-next').innerText()).trim() === next.toLocaleDateString('en-CA'), 'maintenance done today → the next one in 6 months');

  // ── A fault report, closed with its fix ──
  await p.locator('tr[data-unit="Mindray BS-240"] button:has-text("السجل")').click(); await p.waitForSelector('[data-testid="unit-record"]');
  await p.fill('input[aria-label="وصف العطل"]', 'خطأ في الحرارة'); await p.click('[data-testid="ticket-open"]'); await p.waitForTimeout(300);
  const t = (await kv(p, 'station.tickets.v1'))[0];
  ok(t && t.status === 'open' && /^T\d+$/.test(t.ticket_ref), `fault report ${t?.ticket_ref} opened`);
  await p.fill(`input[aria-label="إصلاح ${t.ticket_ref}"]`, 'تبديل الحساس'); await p.click('[data-testid="ticket-close"]'); await p.waitForTimeout(300);
  ok((await kv(p, 'station.tickets.v1'))[0].status === 'done' && (await kv(p, 'station.visits.v1')).some((v) => v.kind === 'repair' && v.ticket_id === t.id), 'closed: the fix is a repair visit on the device');
  await p.click('[data-testid="unit-print"]');
  const card = await p.locator('#doc-sheet').innerText();
  ok(card.includes('SN-7788') && card.includes('تبديل الحساس') && card.includes('صيانة دورية'), 'the device card prints its service history');
  await p.goto(B + '/station/labs?open=' + lab.id); await p.waitForSelector('[data-testid="lab-units"]');
  ok((await p.getByTestId('lab-units').innerText()).includes('1'), 'the lab record links to its devices');

  // ── Forecast: bought every 30 days → due about now ──
  const sales = await kv(p, 'station.sales.v1');
  const s0 = sales[0];
  await kvPut(p, 'station.sales.v1', [{ ...s0, id: 'old-1', sale_no: 900, sale_ref: '900', sale_date: ymdAgo(60) }, { ...s0, sale_date: ymdAgo(30) }]);
  await p.goto(B + '/accounts/forecast'); await p.waitForSelector('[data-testid="forecast-list"]');
  ok(await p.locator('[data-lab="مختبر الخدمة"] tr[data-item="Test Kit"]').count() === 1, 'the lab is expected to need Test Kit (every 30 days)');
  ok((await p.getByTestId('forecast-next').first().innerText()).includes('اليوم'), 'due today');
  await p.click('[data-testid="forecast-quote"]'); await p.waitForURL(/\/station\?quote=/);
  const fq = (await kv(p, 'station.quotes.v1')).at(-1);
  ok(fq && fq.lab_name === 'مختبر الخدمة' && fq.lines[0].qty === 1, 'a quotation with the usual quantity opens on the board');

  // ── Rep order from the phone ──
  const phone = await ctx.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(B + '/reps/order'); await phone.waitForSelector('[data-testid="rep-items"]');
  await phone.fill('input[aria-label="اسم المندوب"]', 'مندوب الهاتف');
  await phone.fill('[data-testid="rep-lab"]', 'مختبر الخدمة');
  for (let i = 0; i < 3; i++) await phone.click('button[aria-label="إضافة Test Kit"]');
  await phone.click('[data-testid="rep-send"]'); await phone.waitForSelector('[data-testid="rep-sent"]');
  const ro = (await kv(phone, 'station.quotes.v1')).find((x) => x.origin === 'rep');
  ok(ro && ro.rep === 'مندوب الهاتف' && ro.lines[0].qty === 3 && ro.net_total === 300000, 'the rep\'s order was sent (3 kits)');
  ok((await kv(phone, 'station.items.v1'))[0].quantity === 499, 'an order takes nothing from the stock');
  await p.goto(B + '/station/quotes?show=rep'); await p.waitForSelector('[data-testid="quotes-list"]'); await p.waitForTimeout(300);
  ok(await p.getByTestId('rep-order-badge').count() === 1 && await p.locator('[data-testid="quotes-list"] tbody tr').count() === 1, 'the station lists it as «طلب مندوب»');
  await p.goto(B + '/accounts'); await p.waitForSelector('[data-testid="dash-attention"]');
  ok((await p.locator('[data-testid="dash-attention"] li[data-kind="repOrders"]').innerText()).includes('مختبر الخدمة'), 'the board\'s «يحتاج انتباهك» lists the rep order');
  // The separate boxes are there when chosen in the settings.
  const sp = (await kv(p, 'station.prefs.v1')) || {};
  await kvPut(p, 'station.prefs.v1', { ...sp, dashV: 2, dashParts: { ...(sp.dashParts || {}), repOrders: true, service: true, forecast: true } });
  await p.reload(); await p.waitForSelector('[data-testid="dash-rep"]');
  ok((await p.getByTestId('dash-rep').innerText()).includes('مختبر الخدمة') && await p.getByTestId('dash-service').count() === 1 && await p.getByTestId('dash-forecast').count() === 1, 'chosen in the settings: rep orders, service and the forecast boxes');
  await phone.close();

  // ── Staff sign-in, permissions and the activity log ──
  await p.goto(B + '/station/settings#features'); await p.waitForSelector('[data-testid="prefs-features"]');
  await p.check('[data-testid="feat-staff"]'); await p.waitForSelector('[data-testid="staff-settings"]');
  await p.fill('input[aria-label="اسم الموظف"]', 'المدير'); await p.fill('input[aria-label="رمز الموظف"]', '1234'); await p.click('[data-testid="staff-add"]');
  for (let i = 0; i < 20 && !((await kv(p, 'station.staff.v1')) || []).length; i++) await p.waitForTimeout(200);
  ok((await kv(p, 'station.staff.v1'))?.[0]?.perms.includes('settings') && !JSON.stringify(await kv(p, 'station.staff.v1')).includes('1234'), 'the first employee is the manager; the PIN is stored hashed');
  await p.reload(); await p.waitForSelector('[data-testid="staff-lock"]');
  ok(true, 'with an employee, the station asks for a PIN');
  for (const d of '9999') await p.keyboard.press(d);
  await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok((await p.locator('[data-testid="staff-lock"] [role=alert]').innerText()).includes('غير صحيح'), 'a wrong PIN is refused');
  for (const d of '1234') await p.keyboard.press(d);
  await p.keyboard.press('Enter'); await p.waitForSelector('[data-testid="staff-settings"]');
  await p.fill('input[aria-label="اسم الموظف"]', 'البائع'); await p.fill('input[aria-label="رمز الموظف"]', '5678'); await p.click('[data-testid="staff-add"]'); await p.waitForTimeout(400);
  ok((await kv(p, 'station.staff.v1')).find((u) => u.name === 'البائع')?.perms.join() === 'sell', 'a seller with the «البيع» permission only');
  await p.click('[data-testid="staff-signout"]'); await p.waitForSelector('[data-testid="staff-lock"]');
  for (const d of '5678') await p.keyboard.press(d);
  await p.keyboard.press('Enter'); await p.waitForSelector('aside');
  ok(await p.locator('aside a[href="/station/settings"]').count() === 0 && await p.locator('aside a[href="/station/items"]').count() === 0 && await p.locator('aside a[href="/station"]').count() === 1, 'the seller\'s menu has no settings or prices');
  await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="no-perm"]');
  ok(true, 'and the settings page says «لا تملك صلاحية»');
  await p.goto(B + '/station'); await p.waitForSelector('[data-testid="board-lab"]');
  await boardSale(p, 'مختبر الخدمة', [{ item: 'Test Kit', qty: 2 }]);
  await p.click('[data-testid="staff-signout"]'); await p.waitForSelector('[data-testid="staff-lock"]');
  for (const d of '1234') await p.keyboard.press(d);
  await p.keyboard.press('Enter'); await p.waitForSelector('aside');
  await p.goto(B + '/station/settings#audit'); await p.waitForSelector('[data-testid="audit-list"]');
  const log = await p.getByTestId('audit-list').innerText();
  ok(/البائع\s+فاتورة جديدة/.test(log) && /البائع\s+تسجيل دخول/.test(log) && log.includes('المدير'), 'the activity log shows the seller\'s invoice and sign-ins');

  // ── Switched off from Settings ──
  await p.goto(B + '/station/settings#features'); await p.waitForSelector('[data-testid="prefs-features"]');
  for (const f of ['service', 'forecast', 'staff']) await p.uncheck(`[data-testid="feat-${f}"]`);
  await p.waitForTimeout(300); await p.reload(); await p.waitForSelector('aside');
  ok(await p.getByTestId('staff-lock').count() === 0, 'sign-in off: no PIN asked');
  const gone = [];
  for (const [page, href] of [['/guide', '/guide/service'], ['/accounts/stats', '/accounts/forecast']]) { await p.goto(B + page); await p.waitForSelector('aside'); await p.waitForTimeout(400); gone.push(await p.locator(`aside a[href="${href}"]`).count()); }
  await p.goto(B + '/station/settings'); await p.waitForSelector('[data-testid="settings-nav"]');
  gone.push(await p.locator('[data-testid="settings-nav"] [data-section="audit"]').count());
  ok(gone.every((n) => n === 0), `and the three pages leave their menus (${gone.join(',')})`);

  // ── «طلب مندوب» lives in «محطة المندوب»: its menu, the old link, switched off from its settings ──
  await p.goto(B + '/station/rep'); await p.waitForURL(/\/reps\/order$/, { timeout: 15000 }).catch(() => {});
  await p.waitForSelector('aside a[href="/reps/order"]', { timeout: 15000 }).catch(() => {});
  ok(new URL(p.url()).pathname === '/reps/order' && await p.locator('aside a[href="/reps/order"]').count() >= 1, 'the old «طلب مندوب» link opens it in the rep station, listed in its menu');
  ok(await p.locator('aside a[href="/station/rep"]').count() === 0, 'and it is gone from the sales station');
  await p.goto(B + '/reps/settings#order'); await p.waitForSelector('[data-testid="feat-reporders"]');
  await p.uncheck('[data-testid="feat-reporders"]'); await p.waitForTimeout(300);
  await p.goto(B + '/reps/order'); await p.waitForTimeout(800);
  ok(await p.locator('text=طلبات المندوبين مطفأة').count() === 1 && await p.getByTestId('rep-items').count() === 0, 'switched off from the rep station\'s settings');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
