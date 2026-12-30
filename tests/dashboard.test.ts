import { test } from "node:test";
import assert from "node:assert/strict";
import { startOfPeriod } from "../src/lib/dashboard";
test("Dashboard date ranges roll over at midnight in Manila", () => {
  const before = Date.parse("2026-12-31T15:59:59Z");
  const after = before + 1000;
  assert.equal(startOfPeriod("all", after), null);
  assert.equal(startOfPeriod("today", before), "2026-12-31T00:00:00+08:00");
  assert.equal(startOfPeriod("month", before), "2026-12-01T00:00:00+08:00");
  assert.equal(startOfPeriod("year", before), "2026-01-01T00:00:00+08:00");
  for (const period of ["today", "month", "year"] as const)
    assert.equal(Date.parse(startOfPeriod(period, after)!), after);
});
