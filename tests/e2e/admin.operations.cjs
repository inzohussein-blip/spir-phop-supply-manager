// The admin panel's daily operations (after spir-lab-manager): the delivery desk (an invoice
// prepared → shipped → delivered, on the calendar on its day), the calendar (week / day, a rep's
// visit added and ticked done), and the staff with a shift, a substitute and the day's attendance.
const { B, ok, launch, done, settled } = require('./lib.cjs');
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = settled(await ctx.newPage());
  const errs = [];
  p.on('pageerror', (e) => errs.push(`${p.url()} ${e.message.slice(0, 140)}`));
  p.on('dialog', (d) => d.accept());

  await p.goto(B + '/login');
  await p.fill('input[name="username"]', 'admin'); await p.fill('input[name="password"]', 'admin123');
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.click('button[type="submit"]')]);
  ok(['/deliveries', '/calendar', '/staff'].length === 3 && await p.locator('aside a[href="/deliveries"]').count() === 1 && await p.locator('aside a[href="/calendar"]').count() === 1
    && await p.locator('aside a[href="/staff"]').count() === 1, 'side menu: delivery desk, calendar, staff and shifts');

  const stamp = Date.now().toString(36);
  const LAB = `مختبر التوصيل ${stamp}`, ITEM = `Ship Kit ${stamp}`, DRIVER = `علي ${stamp}`, A = `أحمد ${stamp}`, S = `سارة ${stamp}`;
  await p.goto(B + '/labs'); await p.click('button:has-text("إضافة مختبر")');
  const d = p.getByRole('dialog');
  await d.locator('input[name=name]').fill(LAB); await d.locator('input[name=phone]').fill('07701112233');
  await d.getByRole('button', { name: 'حفظ' }).click();
  await p.locator('tr', { hasText: LAB }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/inventory');
  const f = p.getByTestId('item-entry').first();
  await f.locator('input[name=name]').fill(ITEM); await f.locator('input[name=device]').fill(`Device ${stamp}`);
  await f.locator('input[name=price]').fill('100000'); await f.locator('input[name=cost]').fill('60000'); await f.locator('input[name=quantity]').fill('10');
  await f.getByRole('button', { name: 'إضافة' }).click();
  await p.locator('tr', { hasText: ITEM }).first().waitFor({ timeout: 15000 });
  await p.goto(B + '/pos');
  await p.getByRole('button', { name: new RegExp(LAB) }).click();
  await p.fill('[data-testid="pos-item-search"]', ITEM);
  await p.locator(`[data-testid="pos-item"][data-name="${ITEM}"]`).getByRole('button', { name: /إضافة/ }).click();
  await p.click('[data-testid="pos-save"]');
  await p.waitForURL(/\/sales\/[0-9a-f-]{36}$/, { timeout: 20000 });

  // ── The delivery desk ──
  const row = () => p.locator('[data-testid="deliveries-list"] tr', { hasText: LAB }).first();
  const st = async () => (await row().getByTestId('delivery-status').innerText()).trim();
  await p.goto(B + '/deliveries'); await row().waitFor({ timeout: 15000 });
  ok((await st()).includes('جديد'), 'the new invoice is on the desk: «جديد»');
  await row().getByTestId('delivery-prepare').click();
  await p.waitForFunction((lab) => [...document.querySelectorAll('[data-testid="deliveries-list"] tr')].some((r) => r.textContent.includes(lab) && r.textContent.includes('قيد التجهيز')), LAB, { timeout: 15000 }).catch(() => {});
  ok((await st()).includes('قيد التجهيز'), 'prepared');
  await row().locator('input[aria-label="الموصِّل"]').fill(DRIVER);
  await row().getByTestId('delivery-ship').click();
  await p.waitForFunction((lab) => [...document.querySelectorAll('[data-testid="deliveries-list"] tr')].some((r) => r.textContent.includes(lab) && r.textContent.includes('في الطريق')), LAB, { timeout: 15000 }).catch(() => {});
  ok((await st()).includes('في الطريق') && (await row().innerText()).includes(DRIVER), 'shipped with its driver');
  await p.goto(B + '/calendar');
  const today = await p.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date()));
  const cell = p.locator(`[data-testid="cal-grid"] [data-day="${today}"]`);
  ok((await cell.locator('li[data-kind="delivery"]').allInnerTexts()).some((t) => t.includes(LAB)), 'the delivery shows on today in the calendar');
  await p.goto(B + '/deliveries');
  await row().locator('input[aria-label="المستلم"]').fill('د. مريم');
  await row().getByTestId('delivery-deliver').click();
  await p.waitForFunction((lab) => ![...document.querySelectorAll('[data-testid="deliveries-list"] tr')].some((r) => r.textContent.includes(lab)), LAB, { timeout: 15000 }).catch(() => {});
  await p.goto(B + '/deliveries?s=delivered');
  ok((await st()).includes('سُلّم') && (await row().innerText()).includes('د. مريم'), 'delivered, with who received it');

  // ── The calendar: a rep's visit ──
  await p.goto(B + '/calendar');
  const cf = p.getByTestId('cal-form');
  await cf.locator('input[aria-label="عنوان الموعد"]').fill(`عرض جهاز ${stamp}`);
  await cf.locator('select[aria-label="المختبر"]').selectOption({ label: LAB });
  await cf.locator('input[aria-label="المسؤول"]').fill('المندوب حسن');
  await cf.getByRole('button', { name: /إضافة/ }).click();
  const visit = cell.locator('li[data-kind="visit"]', { hasText: `عرض جهاز ${stamp}` });
  ok(await visit.waitFor({ timeout: 15000 }).then(() => true, () => false), 'a rep\'s visit added on today');
  await visit.getByTestId('cal-done').click();
  await p.waitForFunction((t) => [...document.querySelectorAll('li[data-kind="visit"]')].some((l) => l.textContent.includes(t) && l.className.includes('line-through')), `عرض جهاز ${stamp}`, { timeout: 15000 }).catch(() => {});
  ok(((await visit.getAttribute('class')) || '').includes('line-through'), 'ticked done');
  await p.click('[data-testid="cal-day"]'); await p.waitForURL(/v=day/);
  ok(await p.locator('[data-testid="cal-grid"] [data-day]').count() === 1, 'the day view shows one day');
  await p.click('[data-testid="cal-week"]'); await p.waitForURL(/v=week/);
  ok(await p.locator('[data-testid="cal-grid"] [data-day]').count() === 7, 'the week view shows seven days');

  // ── Staff: two people, a shift, a substitute, attendance ──
  await p.goto(B + '/staff');
  for (const [n, job] of [[A, 'توصيل'], [S, 'مخزن']]) {
    const sf = p.getByTestId('staff-form');
    await sf.locator('input[aria-label="اسم الموظف"]').fill(n); await sf.locator('input[aria-label="عمل الموظف"]').fill(job);
    await sf.getByRole('button', { name: /إضافة موظف/ }).click();
    await p.locator(`[data-testid="attendance"] tr[data-staff="${n}"]`).waitFor({ timeout: 15000 });
  }
  ok(await p.locator(`[data-testid="attendance"] tr[data-staff="${A}"]`).count() === 1, 'staff added');
  const shf = p.getByTestId('shift-form');
  await shf.locator('select[aria-label="موظف المناوبة"]').selectOption({ label: A });
  await shf.locator('input[aria-label="من"]').fill('23:59'); await shf.locator('input[aria-label="إلى"]').fill('23:59');
  await shf.getByRole('button', { name: /مناوبة/ }).click();
  const chip = p.locator(`[data-testid="shifts-week"] tr[data-staff="${A}"]`).getByTestId('shift').first();
  ok(await chip.waitFor({ timeout: 15000 }).then(() => true, () => false), 'a shift on the week grid');
  const arow = p.locator(`[data-testid="attendance"] tr[data-staff="${A}"]`);
  await arow.getByTestId('att-in').click();
  await p.waitForFunction((n) => document.querySelector(`[data-testid="attendance"] tr[data-staff="${n}"] [data-testid="att-status"]`)?.textContent?.includes('حاضر'), A, { timeout: 15000 }).catch(() => {});
  ok((await arow.getByTestId('att-status').innerText()).includes('حاضر'), 'checked in before the shift: «حاضر»');
  await arow.getByTestId('att-out').click();
  await p.waitForFunction((n) => !document.querySelector(`[data-testid="attendance"] tr[data-staff="${n}"] [data-testid="att-out"]`), A, { timeout: 15000 }).catch(() => {});
  ok(/\d{2}:\d{2}.*\d{2}:\d{2}/.test(await arow.innerText()), 'checked out: both times kept');
  const srow = p.locator(`[data-testid="attendance"] tr[data-staff="${S}"]`);
  await srow.getByTestId('att-absent').click();
  await p.waitForFunction((n) => document.querySelector(`[data-testid="attendance"] tr[data-staff="${n}"] [data-testid="att-status"]`)?.textContent?.includes('غائب'), S, { timeout: 15000 }).catch(() => {});
  ok((await srow.getByTestId('att-status').innerText()).includes('غائب'), 'another marked absent');
  await chip.locator('select[aria-label="البديل"]').selectOption({ label: `بديل: ${S}` });
  // Saved on the server (not a fixed wait): the chip keeps its substitute after a reload.
  for (let i = 0; i < 10; i++) {
    await p.waitForTimeout(500); await p.reload();
    if (await p.locator(`[data-testid="shifts-week"] tr[data-staff="${A}"]`).getByTestId('shift').first().locator('select[aria-label="البديل"]').inputValue().catch(() => '')) break;
  }
  await p.goto(B + '/calendar');
  ok((await cell.locator('li[data-kind="shift"]').allInnerTexts()).some((t) => t.includes(S) && t.includes('بدل')), 'the substitute covers the shift on the calendar');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
