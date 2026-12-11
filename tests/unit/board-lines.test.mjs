// The sales board's lines (components/station/board/lines.ts): a line's discount typed three ways, and
// the lines as the store takes them — then back onto the board from the saved invoice.
import { test } from "node:test";
import assert from "node:assert/strict";

const L = await import("../../src/components/station/board/lines.ts");

const line = (o) => ({ qty: 4, price: 25000, pct: 0, free: 0, note: "", ...o });

test("line discount: a percentage, an amount (never more than the line), a price after the discount", () => {
  assert.equal(L.lineGross(line()), 100000);
  assert.equal(L.lineDisc(line({ pct: 10 })), 10000);
  assert.equal(L.lineDisc(line({ dk: "amount", amt: 15000 })), 15000);
  assert.equal(L.lineDisc(line({ dk: "amount", amt: 500000 })), 100000);
  assert.equal(L.lineDisc(line({ dk: "net", nu: 20000 })), 20000, "4 × (25,000 − 20,000)");
  assert.equal(L.lineDisc(line({ dk: "net", nu: 30000 })), 0, "a price above the list is no discount");
  assert.equal(L.linePct(line({ dk: "amount", amt: 15000 })), 15);
});

test("to the store: the paid quantity with its discount, then the free one", () => {
  const lines = new Map([["kit-a", line({ dk: "amount", amt: 15000, free: 1, note: "ملاحظة" })], ["kit-b", line({ qty: 2, pct: 5 })]]);
  assert.deepEqual(L.toInput(lines), [
    { itemId: "kit-a", qty: 4, unitPrice: 25000, discountPct: 0, discountAmount: 15000, isFree: false, note: "ملاحظة" },
    { itemId: "kit-a", qty: 1, unitPrice: 25000, discountPct: 0, isFree: true, note: "ملاحظة" },
    { itemId: "kit-b", qty: 2, unitPrice: 25000, discountPct: 5, isFree: false, note: "" },
  ]);
});

test("back on the board: a saved invoice's paid and free lines of an item merge into one line", () => {
  const m = L.fromSale({ lines: [
    { item_id: "kit-a", qty: 4, unit_price: 25000, discount_pct: 0, discount_amount: 15000, is_free: false, note: null },
    { item_id: "kit-a", qty: 1, unit_price: 25000, discount_pct: 0, is_free: true, note: null },
    { item_id: "kit-b", qty: 2, unit_price: 25000, discount_pct: 5, is_free: false, note: "ن" },
  ] });
  const a = m.get("kit-a"), b = m.get("kit-b");
  assert.deepEqual([a.qty, a.free, a.dk, a.amt], [4, 1, "amount", 15000]);
  assert.deepEqual([b.qty, b.pct, b.dk, b.note], [2, 5, "pct", "ن"]);
});

test("unsaved changes: the same invoice gives the same snapshot, a changed price does not", () => {
  const f = { lab: " مختبر ", phone: "", city: "", rep: "", date: "2026-11-25", notes: "", pay: "cash", due: "", paidNow: "", mode: "invoice" };
  const one = new Map([["kit-a", line()]]);
  assert.equal(L.snap(f, one), L.snap({ ...f, lab: "مختبر" }, new Map([["kit-a", line()]])));
  assert.notEqual(L.snap(f, one), L.snap(f, new Map([["kit-a", line({ price: 26000 })]])));
  assert.equal(L.plusDays("2026-11-25", 30), "2026-12-25");
});
