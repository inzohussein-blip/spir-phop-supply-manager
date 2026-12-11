// Small checks of the pure helpers (run with: npm test — Node 22's type stripping reads the .ts files).
import { test } from "node:test";
import assert from "node:assert/strict";
import { letterExtras, reissuedValidity } from "../src/lib/letterFields.ts";
import { rangeStart } from "../src/lib/supply/ranges.ts";
import { GOVERNORATES } from "../src/lib/governorates.ts";

const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

test("letter: lines kept, empty ones dropped, fields trimmed", () => {
  const r = letterExtras(form({ items: JSON.stringify([{ desc: " Glucose ", qty: 2 }, { desc: "", qty: 3 }, { desc: "X", qty: 0 }]), plate: " بغداد 1 ", from_gov: "بغداد" }));
  assert.ok(r.ok);
  assert.deepEqual(r.v.items, [{ desc: "Glucose", qty: 2, unit: null, serial: null }]);
  assert.equal(r.v.plate, "بغداد 1");
  assert.equal(r.v.to_gov, null);
});
test("letter: the end of the period cannot come before its start", () => {
  const r = letterExtras(form({ valid_from: "2026-02-10", valid_to: "2026-02-01" }));
  assert.equal(r.ok, false);
});
test("letter: a bad lines field gives no lines, not an error", () => {
  const r = letterExtras(form({ items: "{not json" }));
  assert.ok(r.ok && r.v.items.length === 0);
});
test("letter issued again: same duration from today", () => {
  assert.deepEqual(reissuedValidity({ valid_from: "2026-01-01", valid_to: "2026-01-08" }, "2026-03-10", 7), { valid_from: "2026-03-10", valid_to: "2026-03-17" });
  assert.deepEqual(reissuedValidity({ valid_from: null, valid_to: "2026-01-08" }, "2026-03-10", 5), { valid_from: null, valid_to: "2026-03-15" });
  assert.deepEqual(reissuedValidity({}, "2026-03-10", 5), { valid_from: null, valid_to: null });
});
test("periods start where expected", () => {
  assert.equal(rangeStart("month", "2026-09-29"), "2026-09-01");
  assert.equal(rangeStart("year", "2026-09-29"), "2026-01-01");
  assert.equal(rangeStart("30", "2026-09-29"), "2026-08-31");
  assert.equal(rangeStart("all", "2026-09-29"), "");
});
test("governorates: 19, no repeats", () => {
  assert.equal(GOVERNORATES.length, 19);
  assert.equal(new Set(GOVERNORATES).size, 19);
});
