// «سندات القبض»: its own window under «المختبرات والديون»; the receipt form (the lab, part of what it owes,
// the amount in words, the balance before and after); the voucher on its own printed form (half an A4 by
// default, the invoice's letterhead, its own settings); the amount off the lab's debts and account; the
// accounts' figures; deleting a voucher gives the amount back.
const { B, ok, launch, done, kv, kvPut, resetLocal, sellTo } = require('./lib.cjs');
const near = (a, b) => Math.abs(a - b) <= 3;
(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome'); await resetLocal(p, { 'local.activation.v1': 'legacy' });
  await sellTo(p, 'مختبر الهلالي');
  // What the lab owed before: an opening balance of 832,000.
  const labs = await kv(p, 'station.labs.v1');
  await kvPut(p, 'station.labs.v1', labs.map((l) => (l.name === 'مختبر الهلالي' ? { ...l, opening_balance: 832000 } : l)));
  const lab = labs.find((l) => l.name === 'مختبر الهلالي');

  // ── The window, under «المختبرات والديون» ──
  await p.goto(B + '/station'); await p.waitForSelector('aside nav a', { timeout: 20000 });
  const nav = await p.locator('aside nav a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok(nav.indexOf('/station/receipts') === nav.findIndex((h) => h.startsWith('/station/labs')) + 1, '«سندات القبض» right under «المختبرات والديون» in the menu');
  await p.locator('aside a[href="/station/receipts"]').first().click();
  await p.waitForSelector('[data-testid="receipts-page"]', { timeout: 20000 });

  // ── The receipt form ──
  await p.click('[data-testid="receipt-new"]');
  await p.fill('input[aria-label="المختبر"]', 'مختبر الهلالي');
  ok((await p.getByTestId('receipt-prev').innerText()).includes('832,000'), 'typing the lab\'s name shows what it owes (الطلب السابق)');
  ok((await p.inputValue('input[aria-label="المبلغ"]')) === '832000', 'and fills in the amount with it at once');
  await p.fill('input[aria-label="المبلغ"]', '250,000');
  ok((await p.getByTestId('receipt-next').innerText()).includes('582,000'), 'and what it will owe after (الطلب الحالي)');
  ok((await p.getByTestId('receipt-words').innerText()).includes('مئتان وخمسون ألف'), 'the amount in words as it is typed');
  await p.fill('input[aria-label="وذلك عن"]', 'تسديد جزء من الحساب');
  await p.fill('input[aria-label="المستلم"]', 'مرتضى');
  await p.click('[data-testid="receipt-save"]');
  await p.waitForURL(/\/station\/receipt\//, { timeout: 15000 });
  await p.waitForSelector('[data-testid="voucher"]');

  // ── The voucher ──
  const v = p.getByTestId('voucher');
  ok((await v.getAttribute('data-paper')) === 'A5L', 'printed on half an A4 sheet by default');
  ok((await p.getByTestId('voucher-from').innerText()).includes('مختبر الهلالي') && (await p.getByTestId('voucher-amount').innerText()).includes('250,000'), 'received from the lab, the amount');
  ok((await p.getByTestId('voucher-words').innerText()).includes('فقط مئتان وخمسون ألف دينار عراقي لا غير'), 'the amount in words');
  const bal = await p.getByTestId('voucher-balances').innerText();
  ok(bal.includes('832,000') && bal.includes('582,000'), 'the balance before and after (الطلب السابق / الحالي)');
  ok((await v.innerText()).includes('تسديد جزء من الحساب') && (await v.innerText()).includes('مرتضى'), 'what it was for, and the receiver under his signature');
  ok(await p.locator('#doc-sheet header').count() === 1, 'on the company\'s letterhead (the invoice\'s)');
  const pdf = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  const boxes = [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [+m[1], +m[2]]);
  ok(boxes.length === 1 && near(boxes[0][0], 595) && near(boxes[0][1], 420), `prints on one A5 page across (${boxes.map((x) => x.map(Math.round).join('×'))})`);

  // A taller letterhead (long header text): still one page, drawn a little smaller.
  const st = (await kv(p, 'station.settings.v1')) || {};
  await kvPut(p, 'station.settings.v1', { ...st, headerText: 'سطر أول للترويسة\nسطر ثانٍ\nسطر ثالث\nسطر رابع\nسطر خامس' });
  await p.reload(); await p.waitForSelector('[data-testid="voucher"]'); await p.waitForTimeout(800);
  const tall = (await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  ok([...tall.matchAll(/\/MediaBox/g)].length === 1, 'a taller letterhead still prints on one half page');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.locator('button:has-text("PDF")').first().click()]);
  const made = require('node:fs').readFileSync(await dl.path()).toString('latin1');
  const mb = [...made.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [+m[1], +m[2]]);
  ok(mb.length === 1 && near(mb[0][0], 595) && near(mb[0][1], 420), `its PDF file: one A5 page across (${mb.map((x) => x.map(Math.round).join('×'))})`);
  await kvPut(p, 'station.settings.v1', st);

  // ── Off the debts and the account; in the accounts' figures ──
  const pay = (await kv(p, 'station.payments.v1'))[0];
  ok(pay.amount === 250000 && pay.prev_balance === 832000 && pay.new_balance === 582000 && pay.time && pay.received_by === 'مرتضى', 'kept with its time, receiver and the balances as printed');
  await p.goto(B + '/station/debts'); await p.waitForTimeout(800);
  ok((await p.locator('tr', { hasText: 'مختبر الهلالي' }).first().innerText()).includes('582,000'), 'the lab\'s debt is 582,000 now');
  await p.goto(B + '/accounts'); await p.waitForTimeout(1200);
  ok((await p.getByTestId('dash-collections').innerText()).includes('250,000'), 'counted in the accounts\' «مقبوضات اليوم»');

  // ── Its own settings ──
  await p.goto(B + '/station/settings#receipt'); await p.waitForSelector('[data-testid="prefs-receipt"]', { timeout: 20000 });
  ok(await p.getByTestId('receipt-preview').locator('[data-testid="voucher"]').count() === 1, 'a preview of the voucher beside its settings');
  await p.click('[data-testid="pref-receipt-paper"] button:has-text("A4 كاملة")').catch(() => {});
  await p.locator('[data-testid="pref-receipt-words"]').click();
  await p.fill('input[aria-label="التوقيع الثاني"]', 'المحاسب'); await p.locator('input[aria-label="التوقيع الثاني"]').blur(); await p.waitForTimeout(300);
  const prefs = await kv(p, 'station.prefs.v1');
  ok(prefs.receiptPaper === 'A4' && prefs.receiptWords === false && prefs.receiptSign2 === 'المحاسب', 'paper, words and a second signature saved');
  await p.goto(B + `/station/receipt/${pay.id}`); await p.waitForSelector('[data-testid="voucher"]');
  ok((await v.getAttribute('data-paper')) === 'A4' && await p.getByTestId('voucher-words').count() === 0 && await p.getByTestId('voucher-sign').count() === 2, 'the voucher follows them (A4, no words, two signatures)');

  // ── The list, and deleting gives the amount back ──
  await p.goto(B + '/station/receipts'); await p.waitForSelector('[data-testid="receipts-list"]');
  ok(await p.getByTestId('receipt-row').count() === 1 && (await p.getByTestId('receipts-total').innerText()).includes('250,000'), 'the voucher in the list, with the total');
  await p.click('button[aria-label="حذف السند"]'); await p.waitForTimeout(500);
  await p.goto(B + '/station/debts'); await p.waitForTimeout(800);
  ok((await p.locator('tr', { hasText: 'مختبر الهلالي' }).first().innerText()).includes('832,000'), 'deleted: the amount is back on the lab\'s debt');
  ok(errs.length === 0, `no page errors${errs.length ? ': ' + errs.join(' | ') : ''}`);
  await b.close();
  done();
})().catch((e) => { console.error(e); process.exit(1); });
