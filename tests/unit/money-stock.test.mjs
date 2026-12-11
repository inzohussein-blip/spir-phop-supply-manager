// The station's money and stock, checked on their own (no browser): an invoice's totals, the stock it
// takes and gives back, the average cost, batches first expiring first, credit invoices and what is
// paid of them, a lab's balance and debts, and returns. The same code the stations run
// (src/lib/supply/store.ts and finance.ts), on a fresh empty device for every test.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = await import("../../src/lib/supply/store.ts");
const fin = await import("../../src/lib/supply/finance.ts");

const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); return f; };
const lab = async (name, extra = {}) => {
  await store.saveLab(form({ name }));
  const l = store.getLabs().find((x) => x.name === name);
  if (extra.opening_balance != null || extra.credit_limit != null) await store.setLabAccount(l.id, extra);
  return store.getLabs().find((x) => x.name === name);
};
const item = async (name, { price = 100000, cost = 60000, quantity = 50, device = "قسم الاختبار" } = {}) => {
  const r = await store.saveItem(form({ name, device, price, cost, quantity }));
  assert.ok(r.ok, r.error);
  return store.getItems().find((x) => x.name === name);
};
const line = (it, qty, o = {}) => ({ itemId: it.id, qty, unitPrice: o.price ?? it.price, discountPct: o.pct ?? 0, isFree: !!o.free, ...(o.amount != null ? { discountAmount: o.amount } : {}), ...(o.lotId ? { lotId: o.lotId } : {}) });
const sell = async (l, lines, o = {}) => {
  const r = await store.createSale({ labId: l.id, date: o.date ?? "2026-11-01", lines, ...o });
  assert.ok(r.ok, r.error);
  return store.getSales().find((s) => s.id === r.id);
};
const qtyOf = (it) => store.getItems().find((x) => x.id === it.id).quantity;

beforeEach(() => localStorage.clear());

// ── An invoice's totals ─────────────────────────────────────────────────────
test("invoice: price × quantity, a percentage discount, the net", async () => {
  const l = await lab("زبون المجموع");
  const kit = await item("قطعة الدم");
  const s = await sell(l, [line(kit, 3, { pct: 10 })]);
  assert.equal(s.gross_total, 300000);
  assert.equal(s.discount_total, 30000);
  assert.equal(s.net_total, 270000);
  assert.equal(s.cost_total, 180000); // 3 × the item's cost
});

test("invoice: a discount typed as an amount is never more than its line", async () => {
  const l = await lab("زبون الخصم");
  const kit = await item("قطعة السكر");
  const s = await sell(l, [line(kit, 2, { amount: 25000 }), line(kit, 1, { amount: 900000 })]);
  assert.equal(s.lines[0].line_discount, 25000);
  assert.equal(s.lines[1].line_discount, 100000); // capped at the line's 100,000
  assert.equal(s.net_total, 175000);
});

test("invoice: a free item counts in the total and comes off again; its net is nothing", async () => {
  const l = await lab("زبون المجاني");
  const kit = await item("قطعة الهرمون");
  const s = await sell(l, [line(kit, 2), line(kit, 1, { free: true })]);
  assert.equal(s.gross_total, 300000);
  assert.equal(s.free_value, 100000);
  assert.equal(s.net_total, 200000);
  assert.equal(s.cost_total, 180000, "the free kit still costs the company");
});

test("invoice: rounding the net down to a step, the difference inside the discount", async () => {
  const l = await lab("زبون التقريب");
  const kit = await item("قطعة التقريب", { price: 12750 });
  const s = await sell(l, [line(kit, 1)], { roundTo: 1000 });
  assert.equal(s.net_total, 12000);
  assert.equal(s.rounding, 750);
  assert.equal(s.discount_total, 750);
});

// ── Stock ───────────────────────────────────────────────────────────────────
test("stock: a sale takes its quantity (the free ones too); more than the stock is refused", async () => {
  const l = await lab("زبون المخزن");
  const kit = await item("قطعة المخزن", { quantity: 10 });
  await sell(l, [line(kit, 3), line(kit, 1, { free: true })]);
  assert.equal(qtyOf(kit), 6);
  const r = await store.createSale({ labId: l.id, lines: [line(kit, 7)] });
  assert.equal(r.ok, false);
  assert.match(r.error, /الكمية غير كافية/);
  assert.equal(qtyOf(kit), 6, "a refused sale takes nothing");
});

test("stock: cancelling gives the quantity back; editing moves only the difference", async () => {
  const l = await lab("زبون الإلغاء");
  const kit = await item("قطعة الإلغاء", { quantity: 20 });
  const s = await sell(l, [line(kit, 5)]);
  assert.equal(qtyOf(kit), 15);
  const e = await store.updateSale(s.id, { labId: l.id, date: s.sale_date, lines: [line(kit, 8)] });
  assert.ok(e.ok, e.error);
  assert.equal(qtyOf(kit), 12, "edited from 5 to 8: 3 more taken");
  assert.ok((await store.cancelSale(s.id)).ok);
  assert.equal(qtyOf(kit), 20);
  assert.equal(store.getSales().find((x) => x.id === s.id).status, "cancelled");
});

test("stock: an entry at a new price makes the cost the weighted average", async () => {
  const kit = await item("قطعة الكلفة", { cost: 1000, quantity: 10 });
  assert.ok((await store.addStock(form({ item_id: kit.id, qty: 10, unit_cost: 2000 }))).ok);
  const after = store.getItems().find((x) => x.id === kit.id);
  assert.equal(after.quantity, 20);
  assert.equal(after.cost, 1500);
  // A purchase received the same way: (20 × 1500 + 20 × 3000) / 40.
  store.receiveStock([{ itemId: kit.id, qty: 20, unitCost: 3000 }], { note: "شراء" });
  assert.equal(store.getItems().find((x) => x.id === kit.id).cost, 2250);
});

test("stock: a count adjustment can take stock away, never below zero", async () => {
  const kit = await item("قطعة التسوية", { quantity: 5 });
  assert.ok((await store.addStock(form({ item_id: kit.id, qty: -3, kind: "adjust" }))).ok);
  assert.equal(qtyOf(kit), 2);
  const r = await store.addStock(form({ item_id: kit.id, qty: -3, kind: "adjust" }));
  assert.equal(r.ok, false);
  assert.match(r.error, /أقل من صفر/);
  assert.equal(qtyOf(kit), 2, "a refused adjustment changes nothing");
  assert.ok((await store.addStock(form({ item_id: kit.id, qty: 4, kind: "adjust" }))).ok, "up is always fine");
  assert.equal(qtyOf(kit), 6);
});

test("sync: two devices sold the same kit; the balance the sync left is rebuilt from the history before a stocktake", async () => {
  const l = await lab("زبون القسمين");
  const kit = await item("قطعة القسمين", { quantity: 10 });
  await sell(l, [line(kit, 2)]); // this device: 10 → 8
  // The other device's sale arrives (its movement), and its copy of the item — saved before it knew of
  // this device's sale — overwrites the balance here: 7 instead of 5.
  localStorage.setItem(store.K.moves, JSON.stringify([...store.getMoves(), { id: "other-move", at: Date.now(), itemId: kit.id, qty: -3, kind: "sale", note: "جهاز آخر" }]));
  localStorage.setItem(store.K.items, JSON.stringify(store.getItems().map((i) => (i.id === kit.id ? { ...i, quantity: 7 } : i))));
  assert.equal(qtyOf(kit), 7, "the overwritten balance");
  // Counted on the shelf: 5. Nothing to adjust — 10 − 2 − 3 is 5.
  const r = await store.saveCount({ lines: [{ item_id: kit.id, counted: 5, whole: true }] });
  assert.ok(r.ok, r.error);
  const c = store.getCounts().at(-1).lines[0];
  assert.deepEqual([c.system, c.counted, c.diff], [5, 5, 0]);
  assert.equal(qtyOf(kit), 5);
});

test("batches: a sale takes the first expiring first, and a return goes back into it", async () => {
  const l = await lab("زبون الدفعات");
  const kit = await item("قطعة الدفعات", { quantity: 0 });
  store.receiveStock([{ itemId: kit.id, qty: 5, lot: "LATE", expiry: "2028-01-01" }, { itemId: kit.id, qty: 5, lot: "SOON", expiry: "2027-01-01" }], { note: "استلام" });
  const lotId = (name) => store.getLots().find((x) => x.lot === name).id;
  const s = await sell(l, [line(kit, 7)]);
  const bal = store.lotBalances();
  assert.equal(bal.get(lotId("SOON")), 0, "the soonest batch is used up first");
  assert.equal(bal.get(lotId("LATE")), 3);
  const r = await store.createReturn(s.id, { lines: [{ line: 0, qty: 2 }] });
  assert.ok(r.ok, r.error);
  assert.equal(store.lotBalances().get(lotId("LATE")), 5, "given back to the batch taken last");
  assert.equal(qtyOf(kit), 5);
});

// ── Credit invoices, payments and balances ──────────────────────────────────
test("credit: the amount paid with the invoice is a receipt; the rest stays owed", async () => {
  const l = await lab("زبون الآجل");
  const kit = await item("قطعة الآجل");
  const s = await sell(l, [line(kit, 5)], { pay: "credit", paid_now: 300000 });
  const pays = store.getPayments();
  assert.equal(pays.length, 1);
  assert.equal(pays[0].amount, 300000);
  assert.equal(pays[0].sale_id, s.id);
  const due = fin.saleDues().get(s.id);
  assert.equal(due.paid, 300000);
  assert.equal(due.remaining, 200000);
  assert.equal(due.status, "partial");
  assert.equal(fin.labAccount(l.id).balance, 200000);
});

test("credit: more paid with the invoice than it is counts as the invoice", async () => {
  const l = await lab("زبون الزيادة");
  const kit = await item("قطعة الزيادة");
  const s = await sell(l, [line(kit, 1)], { pay: "credit", paid_now: 999999 });
  assert.equal(store.getPayments()[0].amount, 100000);
  assert.equal(fin.saleDues().get(s.id).status, "paid");
  assert.equal(fin.labAccount(l.id).balance, 0);
});

test("credit: a cash invoice never adds to what the lab owes", async () => {
  const l = await lab("زبون النقد");
  const kit = await item("قطعة النقد");
  await sell(l, [line(kit, 2)]);
  assert.equal(fin.labAccount(l.id).balance, 0);
});

test("balance: payments pay the opening balance first, then the oldest invoices", async () => {
  const l = await lab("زبون الأقدم", { opening_balance: 50000 });
  const kit = await item("قطعة الأقدم");
  const a = await sell(l, [line(kit, 1)], { pay: "credit", date: "2026-10-01" });
  const b = await sell(l, [line(kit, 1)], { pay: "credit", date: "2026-10-15" });
  assert.equal(fin.labAccount(l.id).balance, 250000);
  assert.ok((await store.addPayment({ lab_id: l.id, amount: 120000 })).ok);
  const dues = fin.saleDues();
  assert.equal(dues.get(a.id).paid, 70000, "50,000 to the opening balance, 70,000 to the oldest invoice");
  assert.equal(dues.get(b.id).paid, 0);
  assert.equal(fin.labAccount(l.id).balance, 130000);
  const receipt = store.getPayments().at(-1);
  assert.equal(receipt.prev_balance, 250000);
  assert.equal(receipt.new_balance, 130000);
});

test("balance: an invoice past its due date and not paid is overdue; one without a date never is", async () => {
  const l = await lab("زبون المتأخر");
  const kit = await item("قطعة المتأخر");
  const late = await sell(l, [line(kit, 1)], { pay: "credit", due_date: "2026-01-01" });
  const open = await sell(l, [line(kit, 1)], { pay: "credit" });
  const dues = fin.saleDues("2026-11-25");
  assert.equal(dues.get(late.id).overdue, true);
  assert.equal(dues.get(open.id).overdue, false);
  assert.equal(fin.labAccounts("2026-11-25").find((a) => a.lab.id === l.id).overdue, 100000);
});

test("balance: «ديون سابقة» is what the lab owes apart from this invoice", async () => {
  const l = await lab("زبون السابق", { opening_balance: 40000 });
  const kit = await item("قطعة السابق");
  const s = await sell(l, [line(kit, 1)], { pay: "credit", paid_now: 30000 });
  assert.equal(fin.previousDebt(l.id, s.id), 40000);
  assert.equal(fin.previousDebt(l.id), 110000, "a new invoice: everything owed now");
});

test("receipts: numbered in order", async () => {
  const l = await lab("زبون الأرقام");
  await store.addPayment({ lab_id: l.id, amount: 1000 });
  await store.addPayment({ lab_id: l.id, amount: 2000 });
  assert.deepEqual(store.getPayments().map((p) => p.receipt_no), [1, 2]);
  assert.equal((await store.addPayment({ lab_id: l.id, amount: 0 })).ok, false, "an empty amount is refused");
});

// ── Returns ─────────────────────────────────────────────────────────────────
test("returns: part of a credit invoice comes off the balance and back into the stock", async () => {
  const l = await lab("زبون المرتجع");
  const kit = await item("قطعة المرتجع", { quantity: 10 });
  const s = await sell(l, [line(kit, 4, { pct: 10 })], { pay: "credit" });
  assert.equal(fin.labAccount(l.id).balance, 360000);
  const r = await store.createReturn(s.id, { lines: [{ line: 0, qty: 1 }] });
  assert.ok(r.ok, r.error);
  const ret = store.getReturns()[0];
  assert.equal(ret.refund, "credit");
  assert.equal(ret.total, 90000, "returned at the price paid (after its discount)");
  assert.equal(fin.labAccount(l.id).balance, 270000);
  assert.equal(qtyOf(kit), 7);
  assert.deepEqual(store.returnable(store.getSales()[0]), [3]);
});

test("returns: never more than what is left; an invoice with a return cannot be cancelled until it is deleted", async () => {
  const l = await lab("زبون الحدود");
  const kit = await item("قطعة الحدود", { quantity: 10 });
  const s = await sell(l, [line(kit, 2)]);
  assert.ok((await store.createReturn(s.id, { lines: [{ line: 0, qty: 2 }] })).ok);
  const again = await store.createReturn(s.id, { lines: [{ line: 0, qty: 1 }] });
  assert.equal(again.ok, false);
  assert.equal((await store.cancelSale(s.id)).ok, false);
  assert.equal(store.getReturns()[0].refund, "cash", "a cash invoice is paid back in cash");
  assert.ok((await store.deleteReturn(store.getReturns()[0].id)).ok);
  assert.equal(qtyOf(kit), 8, "deleting the return takes its items out again");
  assert.ok((await store.cancelSale(s.id)).ok);
  assert.equal(qtyOf(kit), 10);
});
