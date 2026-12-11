/**
 * Shared helpers for the browser tests (run by tests/e2e/run.cjs and in CI).
 *  - E2E_BASE: site address (default http://localhost:3456)
 *  - CHROME_PATH: a Chromium to use instead of Playwright's own download
 *  - E2E_OWNER_PASSWORD: owner password of /license in the "codes" run
 */
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright-core");

const B = (process.env.E2E_BASE || "http://localhost:3456").replace(/\/$/, "");
const OWNER = process.env.E2E_OWNER_PASSWORD || "owner-test-pass";
let pass = 0, fail = 0;

function ok(cond, msg) {
  if (cond) pass++; else fail++;
  console.log((cond ? "PASS " : "FAIL ") + msg);
}
function launch(args = []) {
  const executablePath = process.env.CHROME_PATH || undefined;
  // A UTF-8 locale, as on people's computers: without one Chromium names an Arabic download «download».
  const env = { ...process.env, LANG: process.env.LANG || "C.UTF-8", LC_ALL: process.env.LC_ALL || "C.UTF-8" };
  const b = chromium.launch({ env, ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}) });
  // UI=new runs a suite in the new green look (the classic look is the default).
  return process.env.UI !== "new" ? b : b.then((browser) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (o) => {
      const c = await newContext(o);
      await c.addInitScript(() => { try { localStorage.setItem("supply-ui", "new"); } catch { /* ignore */ } });
      return c;
    };
    browser.newPage = async (o) => (await browser.newContext(o)).newPage();
    return browser;
  });
}
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "lab-e2e-"));
/** A file path for screenshots / downloads that never lands in the repository. */
const tmp = (name) => path.join(outDir, name);
/** Pages in a PDF produced by page.pdf(). */
const pdfPages = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) || []).length;
function done(label) {
  console.log(`${label || path.basename(process.argv[1])}: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}

// Station data lives in IndexedDB "lab-local" (src/lib/local/kv.ts); these read / change it from a test.
const IDB = `(() => new Promise((res, rej) => { const r = indexedDB.open('lab-local', 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }))`;
/** The stored JSON value of a station key (null when missing). */
const kv = (page, k) => page.evaluate(async ([k, IDB]) => {
  const d = await (0, eval)(IDB)();
  const v = await new Promise((res) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
  d.close();
  const raw = v ?? localStorage.getItem(k);
  return raw == null ? null : JSON.parse(raw);
}, [k, IDB]);
/** Write (or with null, delete) a station key directly; reload the page afterwards. */
const kvPut = (page, k, value) => page.evaluate(async ([k, value, IDB]) => {
  const d = await (0, eval)(IDB)();
  await new Promise((res) => { const tx = d.transaction('kv', 'readwrite'); const s = tx.objectStore('kv');
    if (value == null) s.delete(k); else s.put(JSON.stringify(value), k); tx.oncomplete = tx.onerror = res; });
  d.close(); localStorage.removeItem(k);
}, [k, value, IDB]);
/** A clean device: empty localStorage (plus the given keys) and no station data; reload afterwards. */
const resetLocal = (page, keep = {}) => page.evaluate(async (keep) => {
  localStorage.clear();
  for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, v);
  await new Promise((res) => { const r = indexedDB.deleteDatabase('lab-local'); r.onsuccess = r.onerror = r.onblocked = res; });
}, keep);

// The panel's dates are Baghdad's (src/lib/utils.ts): a test's «today» must be the same day, also
// between 21:00 and 24:00 UTC.
const ymdBaghdad = (days = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(Date.now() + days * 86400000));
// The admin panel streams its pages: until React swaps the streamed part in, the page briefly holds
// it twice (a hidden <div id="S:…"> copy). After each load, wait for that to settle.
const streamsSettled = (page) => page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), null, { timeout: 15000 }).catch(() => {});
function settled(page) {
  for (const m of ['goto', 'reload']) {
    const orig = page[m].bind(page);
    page[m] = async (...a) => { const r = await orig(...a); await streamsSettled(page); return r; };
  }
  return page;
}
module.exports = { B, OWNER, ok, launch, tmp, pdfPages, done, kv, kvPut, resetLocal, ymdBaghdad, settled };

/** Move inside a station through its side menu (as a user does: no page reload), else load the page. */
async function nav(page, href) {
  const link = page.locator(`aside a[href="${href}"]`).first();
  const box = (await link.count()) ? await link.boundingBox() : null;
  const vw = page.viewportSize()?.width ?? 1440;
  if (box && box.x >= 0 && box.x + box.width <= vw) {
    await link.click();
    await page.waitForURL((u) => u.pathname === href, { timeout: 20000 });
  } else {
    // Phone width (the menu is a closed drawer): let the last save reach the disk, then load.
    await page.waitForTimeout(500);
    await page.goto(B + href);
  }
}

/**
 * A sale on the sales station, through its screens: the lab (added when this device does not have
 * it), a test item with stock (added once), then one kit sold on the order board — and `free` more
 * as free items. Ends on the invoice page.
 */
/** A line's free quantity, whatever way Settings show its box (🎁 opens it; folded opens the triangle). */
async function fillFree(line, n) {
  if (!(await line.getByTestId('line-free').count())) {
    if (await line.getByTestId('line-free-open').count()) await line.getByTestId('line-free-open').click();
    else if (await line.getByTestId('line-more').count()) await line.getByTestId('line-more').click();
  }
  await line.getByTestId('line-free').fill(String(n));
}
async function sellTo(page, labName, { item = 'Test Kit', price = '100000', free = 0 } = {}) {
  await page.goto(B + '/station/labs');
  await page.waitForSelector('button:has-text("إضافة مختبر")', { timeout: 20000 });
  if (!(await page.locator('tr', { hasText: labName }).count())) {
    await page.click('button:has-text("إضافة مختبر")');
    const d = page.getByRole('dialog');
    await d.locator('input[name=name]').fill(labName);
    await d.locator('input[name=phone]').fill('07701112233');
    await d.getByRole('button', { name: 'حفظ' }).click();
    await page.locator('tr', { hasText: labName }).first().waitFor({ timeout: 10000 });
  }
  await page.waitForTimeout(500); await page.goto(B + '/store/inventory');
  await page.waitForSelector('[data-testid="item-entry"]', { timeout: 20000 });
  if (!(await page.locator('[data-testid="stock-list"] tr', { hasText: item }).count())) {
    await stockEntry(page, [{ device: 'Test Device', name: item, qty: 500, cost: 60000, sale: price }], { kind: 'opening' });
    await page.locator('[data-testid="stock-list"] tr', { hasText: item }).first().waitFor({ timeout: 10000 });
  }
  await nav(page, '/station');
  await page.waitForSelector('[data-testid="board-lab"]', { timeout: 20000 });
  await boardSale(page, labName, [{ item, free }]);
  await page.click('a:has-text("PDF وواتساب")');
  await page.waitForURL(/\/station\/invoice\//, { timeout: 15000 });
}
/**
 * «إدخال مخزني» (the stock entry): a purchase from `supplier`, or an opening balance — each line
 * device · material · quantity · (lot · expiry) · purchase price · sale price — then save.
 */
async function stockEntry(page, lines, { kind = 'purchase', supplier = '' } = {}) {
  await page.waitForSelector('[data-testid="purchase-form"]', { timeout: 20000 });
  const tab = page.locator(`[data-testid="entry-kind-${kind}"]`);
  if (await tab.count()) await tab.click();
  if (supplier) await page.fill('input[aria-label="اسم المورّد"]', supplier);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], n = i + 1;
    if (i > 0) await page.click('[data-testid="purchase-add-row"]');
    if (l.device != null) await page.fill(`input[aria-label="جهاز السطر ${n}"]`, l.device);
    await page.fill(`input[aria-label="مادة السطر ${n}"]`, l.name);
    await page.fill(`input[aria-label="عدد السطر ${n}"]`, String(l.qty ?? 1));
    if (l.lot) await page.fill(`input[aria-label="لوت السطر ${n}"]`, l.lot);
    if (l.expiry) await page.fill(`input[aria-label="إكسباير السطر ${n}"]`, l.expiry);
    if (l.cost != null) await page.fill(`input[aria-label="سعر السطر ${n}"]`, String(l.cost));
    if (l.sale != null) await page.fill(`input[aria-label="سعر بيع السطر ${n}"]`, String(l.sale));
  }
  await page.click('[data-testid="purchase-save"]'); await page.waitForTimeout(400);
}
/** On the order board: the lab, then each item (its paid quantity and free quantity), then save. */
async function boardSale(page, labName, lines) {
  await page.fill('[data-testid="board-lab"]', labName);
  for (const { item, qty = 1, free = 0 } of lines) {
    await page.fill('[data-testid="board-search"]', item);
    await page.locator(`[data-testid="board-item"][data-name="${item}"]`).first().click();
    const line = page.locator(`[data-testid="board-line"][data-name="${item}"]`).first();
    if (qty !== 1) await line.getByTestId('line-qty').fill(String(qty));
    if (free) await fillFree(line, free);
  }
  await page.click('[data-testid="board-save"]');
  await page.waitForURL(/\/station\?edit=/, { timeout: 15000 });
}
/** The lab names on this device's saved sales. */
const saleLabs = async (page) => ((await kv(page, 'station.sales.v1')) || []).map((s) => s.lab_name);

module.exports.sellTo = sellTo;
module.exports.fillFree = fillFree;
module.exports.stockEntry = stockEntry;
module.exports.boardSale = boardSale;
module.exports.nav = nav;
module.exports.saleLabs = saleLabs;
