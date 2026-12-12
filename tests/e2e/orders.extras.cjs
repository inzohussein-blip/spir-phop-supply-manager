// «الطلبات أونلاين» extras: the expiry of a supplier product enters the stock with its batch (and the
// board warns about it), the customer is offered a WhatsApp message on every stage (in the shop's
// own words), a courier hands over the cash with a statement, the report shows each order's profit,
// and a product gets a photo for the order page.
const { B, ok, launch, done, kv, resetLocal } = require('./lib.cjs');

const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
// A 2×2 red PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome');
  await resetLocal(p, { 'local.activation.v1': 'legacy' });

  // The shop's own wording for «delivered».
  await p.goto(B + '/orders/settings');
  await p.locator('text=رسائل واتساب').first().click();
  await p.fill('[aria-label="رسالة تم التسليم"]', 'وصلك الطلب {الطلب} يا {الاسم} — نورتنا');
  await p.click('[data-testid="orders-messages-save"]');
  await p.waitForTimeout(200);
  const st = await kv(p, 'orders.settings.v1');
  ok(st && st.messages && /نورتنا/.test(st.messages.delivered || ''), 'the message of a stage is saved in the shop\'s words');

  // The market dollar, typed in Arabic digits with a thousands separator; the others follow from it.
  await p.goto(B + '/orders/platforms');
  await p.fill('[aria-label="سعر USD"]', '١٬٦٢٠');
  await p.click('[data-testid="rates-from-usd"]');
  ok(await p.inputValue('[aria-label="سعر AED"]') === String(Math.round(1620 / 3.6725)), 'the other currencies are worked out from the dollar (AED pegged)');
  await p.click('[data-testid="rates-save"]');
  await p.waitForTimeout(200);
  const rs = await kv(p, 'orders.settings.v1');
  ok(rs.rates.USD === 1620 && rs.rates_at > 0, `a rate typed in Arabic digits is read (${rs.rates.USD})`);

  // A courier.
  await p.goto(B + '/orders/delivery');
  await p.fill('[aria-label="اسم شركة التوصيل"]', 'توصيل السريع');
  await p.fill('[aria-label="أجرة بغداد"]', '3000');
  await p.fill('[aria-label="أجرة المحافظات"]', '5000');
  await p.click('[data-testid="courier-save"]');
  await p.waitForTimeout(200);

  // A supplier order (skincare from Amazon).
  await p.goto(B + '/orders/new');
  await p.click('[data-testid="source-supplier"]');
  await p.fill('[aria-label="اسم الزبون"]', 'نور علي');
  await p.fill('[aria-label="هاتف الزبون"]', '07709876543');
  await p.fill('[aria-label="المحافظة"]', 'بغداد');
  if (await p.locator('[data-testid="order-line"]').count() === 0) await p.click('[data-testid="add-ext"]');
  await p.fill('[aria-label="رابط السطر 1"]', 'https://www.amazon.com/dp/B00SERUM');
  await p.fill('[aria-label="اسم السطر 1"]', 'Niacinamide Serum');
  await p.locator('[aria-label="سعر الموقع للسطر 1"]').pressSequentially('12.99');
  ok(await p.inputValue('[aria-label="سعر الموقع للسطر 1"]') === '12.99', 'a decimal supplier price can be typed (12.99)');
  ok(/1,620/.test(await p.innerText('[data-testid="rates-note"]')), 'the dollar rate in use is shown on the order');
  await p.waitForTimeout(200);
  await p.click('[data-testid="order-save"]');
  await p.waitForURL(/\/orders\/view\?id=/);
  let o0 = (await kv(p, 'orders.orders.v1'))[0];
  ok(o0.lines[0].foreignPrice === 12.99 && o0.lines[0].rate === 1620, 'priced at the saved rate');
  // Bought later at a higher market rate: the cost is worked out again, the customer's price stays.
  await p.fill('[aria-label="سعر الصرف الفعلي"]', '1700');
  await p.locator('[aria-label="سعر الصرف الفعلي"]').blur();
  await p.waitForTimeout(200);
  const o1 = (await kv(p, 'orders.orders.v1'))[0];
  ok(o1.lines[0].rate === 1700 && o1.costTotal > o0.costTotal && o1.total === o0.total, `the actual purchase rate updates the cost only (${o0.costTotal} → ${o1.costTotal})`);

  // Its expiry, written before it arrives; its courier.
  const exp = plusDays(10);
  await p.fill('[aria-label="صلاحية السطر 1"]', exp);
  await p.waitForTimeout(200);
  await p.selectOption('[aria-label="شركة التوصيل"]', { label: 'توصيل السريع' });
  await p.waitForTimeout(200);

  await p.click('[data-testid="go-confirmed"]');
  await p.waitForSelector('[data-testid="order-ask-tell"]', { timeout: 5000 }).catch(() => {});
  ok(await p.locator('[data-testid="order-ask-tell"]').count() === 1, 'after a stage change the customer is offered a WhatsApp message');
  const go = async (list) => {
    for (const s of list) {
      await p.click(`[data-testid="go-${s}"]`);
      await p.waitForFunction((x) => !document.querySelector(`[data-testid="go-${x}"]`), s, { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(250);
    }
  };
  await go(['ordered', 'shipped', 'arrived']);
  // In the warehouse now: the board warns that it expires soon (sell it first).
  const viewUrl = p.url();
  await p.goto(B + '/orders');
  await p.waitForSelector('[data-testid="orders-expiry"]', { timeout: 5000 }).catch(() => {});
  ok(await p.locator('[data-testid="orders-expiry"]').count() === 1, 'the orders board warns about stock that expires soon');
  await p.goto(viewUrl);
  await p.waitForSelector('[data-testid="go-ready"]');
  await go(['ready', 'out', 'delivered']);
  const href = await p.getAttribute('[data-testid="order-tell"]', 'href');
  ok(/%D9%86%D9%88%D8%B1%D8%AA%D9%86%D8%A7|نورتنا/.test(decodeURIComponent(href || '')), 'the message of «delivered» uses the shop\'s own words');
  // Opening WhatsApp marks the stage as told (the link would open a new tab: count the click only).
  await p.evaluate(() => { window.open = () => null; });
  await p.$eval('[data-testid="order-tell"]', (a) => { a.removeAttribute('target'); a.setAttribute('href', '#'); a.click(); });
  await p.waitForTimeout(200);
  let o = (await kv(p, 'orders.orders.v1'))[0];
  ok(o.status === 'delivered' && o.history[o.history.length - 1].notified, 'telling the customer is noted in the order\'s history');
  ok(o.courierFee === 3000, `the courier's fee is taken from its Baghdad fee (${o.courierFee})`);

  const lots = (await kv(p, 'station.lots.v1')) || [];
  ok(lots.some((l) => l.expiry === exp && l.lot === o.ref), 'the product entered the stock as a batch with its expiry');

  // The courier hands over the cash: what is expected is the parcel's cash less its fee.
  await p.goto(B + '/orders/delivery');
  await p.waitForSelector('[data-testid="courier-balance"]');
  const expected = Number((await p.innerText('[data-testid="settle-expected"]')).replace(/[^\d-]/g, ''));
  ok(expected === o.total - o.deposit - 3000, `expected from the courier: cash less its fee (${expected})`);
  await p.fill('[aria-label="المبلغ المستلم"]', String(expected - 1000));
  await p.click('[data-testid="courier-settle"]');
  await p.waitForSelector('[data-testid="settlement-row"]', { timeout: 5000 }).catch(() => {});
  const sts = (await kv(p, 'orders.settlements.v1')) || [];
  ok(sts.length === 1 && sts[0].expected === expected && sts[0].received === expected - 1000, 'the hand-over is kept as a statement, with what came short');
  o = (await kv(p, 'orders.orders.v1'))[0];
  ok(o.collected && o.settledId === sts[0].id, 'the order is collected and closed by that statement');
  ok(await p.locator('[data-testid="courier-balance"]').count() === 0, 'nothing is left with the courier');

  // The report: the order's profit and the net after delivery.
  await p.goto(B + '/orders/report');
  await p.waitForSelector('[data-testid="report-order"]', { timeout: 5000 }).catch(() => {});
  ok(await p.locator('[data-testid="report-order"]').count() === 1, 'the report lists each delivered order with its profit');
  const net = Number((await p.innerText('[data-testid="report-net"]')).replace(/[^\d-]/g, ''));
  ok(net === o.itemsTotal - o.discount - o.costTotal + o.deliveryFee - 3000, `the net profit counts delivery and the courier's fee (${net})`);
  ok(await p.locator('[data-testid="report-products"] tbody tr').count() === 1, 'and each product\'s profit');

  // A photo for the product (now in the stock) on the order page.
  await p.goto(B + '/orders/shop');
  await p.waitForSelector('[data-testid="photo-row"]', { timeout: 5000 }).catch(() => {});
  ok(await p.locator('[data-testid="photo-row"]').count() >= 1, 'the products of the order page are listed for their photos');
  await p.locator('[data-testid="photo-row"] input[type="file"]').first().setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
  await p.waitForFunction(async () => document.querySelector('[data-testid="photo-row"] img') !== null, null, { timeout: 5000 }).catch(() => {});
  const photos = (await kv(p, 'orders.photos.v1')) || {};
  const one = Object.values(photos)[0];
  ok(typeof one === 'string' && one.startsWith('data:image/jpeg'), 'the photo is kept small (JPEG) for the page');

  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await b.close();
  done('orders.extras');
})();
