// «الطلبات أونلاين»: an order from an online supplier (Amazon link) priced in dinars from the exchange
// rate, moved through every stage: on arrival it enters the stock, with the courier it becomes an
// invoice (the deposit as paid), and the cash collected on delivery is a payment on that invoice.
const { B, ok, launch, done, kv, resetLocal } = require('./lib.cjs');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(B + '/welcome');
  await resetLocal(p, { 'local.activation.v1': 'legacy' });

  await p.goto(B + '/orders/new');
  await p.click('[data-testid="source-supplier"]');
  await p.fill('[aria-label="اسم الزبون"]', 'سارة أحمد');
  await p.fill('[aria-label="هاتف الزبون"]', '07701234567');
  await p.fill('[aria-label="المحافظة"]', 'البصرة');
  if (await p.locator('[data-testid="order-line"]').count() === 0) await p.click('[data-testid="add-ext"]');
  await p.fill('[aria-label="رابط السطر 1"]', 'https://www.amazon.com/dp/B00TEST');
  await p.fill('[aria-label="اسم السطر 1"]', 'CeraVe Cleanser');
  await p.fill('[aria-label="سعر الموقع للسطر 1"]', '20');
  await p.waitForTimeout(200);
  const price = Number((await p.inputValue('[aria-label="سعر السطر 1"]')).replace(/\D/g, ''));
  ok(price > 20 * 1500, `the dinar price comes from the rate, shipping and margin (${price})`);
  const plat = await p.locator('[aria-label="مورّد السطر 1"] option:checked').innerText();
  ok(/amazon/i.test(plat), `the supplier is found from the link (${plat})`);
  await p.click('[data-testid="order-save"]');
  await p.waitForURL(/\/orders\/view\?id=/);

  let o = (await kv(p, 'orders.orders.v1'))[0];
  ok(o && o.status === 'new' && o.total === price + o.deliveryFee && o.deliveryFee > 0, 'saved as new, with the delivery fee of another governorate');

  for (const s of ['confirmed', 'ordered', 'shipped', 'arrived', 'ready', 'out', 'delivered']) {
    await p.click(`[data-testid="go-${s}"]`);
    await p.waitForFunction((st) => !document.querySelector(`[data-testid="go-${st}"]`), s, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(300);
  }
  o = (await kv(p, 'orders.orders.v1'))[0];
  ok(o.status === 'delivered', `went through every stage (${o.status})`);
  ok(o.received, 'on arrival the product entered the stock');
  const sales = (await kv(p, 'station.sales.v1')) || [];
  ok(o.saleId && sales.some((s) => s.id === o.saleId), 'with the courier it became an invoice in the sales station');

  await p.click('[data-testid="order-collect"]');
  await p.waitForTimeout(400);
  o = (await kv(p, 'orders.orders.v1'))[0];
  ok(o.collected, 'the cash collected is recorded on the invoice');

  await p.goto(B + '/orders');
  await p.waitForSelector('[data-testid="filter-all"]');
  ok(await p.locator('[data-testid="order-row"]').count() === 0, 'the board opens on the open orders: a delivered one is not there');
  await p.click('[data-testid="filter-all"]');
  ok(await p.locator('[data-testid="order-row"]').count() === 1, '«الكل» lists it');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await b.close();
  done('orders.flow');
})();
