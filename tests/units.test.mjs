// Small checks of the pure helpers (run with: npm test — Node 22's type stripping reads the .ts files).
import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeStart } from "../src/lib/supply/ranges.ts";
import { GOVERNORATES } from "../src/lib/governorates.ts";

const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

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
