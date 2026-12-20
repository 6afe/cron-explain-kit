import { test } from "node:test";
import assert from "node:assert/strict";
import { nextRuns, previousRuns, nextRunsInTimezone } from "../src/index.js";

test("run count is bounded (no unbounded date generation)", () => {
  assert.throws(() => nextRuns("* * * * *", { count: 1e7 }), /count/);
  assert.throws(() => previousRuns("* * * * *", { count: 10001 }), /count/);
  assert.throws(
    () => nextRunsInTimezone("* * * * *", { timeZone: "Asia/Riyadh", count: 10001 }),
    /count/);
  assert.equal(nextRuns("* * * * *", { count: 3 }).length, 3);
});
