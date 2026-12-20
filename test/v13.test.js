import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseCron, isValidCron, explainCron, matchesCron, nextRuns, previousRuns,
  nextRunsInTimezone, validateCron,
} from "../src/index.js";

const ymd = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const from = new Date(2027, 0, 1, 0, 0, 0);

test("? behaves like * in day fields", () => {
  assert.deepEqual(parseCron("0 9 ? * 1-5"), parseCron("0 9 * * 1-5"));
  assert.equal(explainCron("0 9 ? * MON-FRI"), explainCron("0 9 * * MON-FRI"));
  assert.equal(explainCron("0 9 1 * ?"), "At 09:00, on day 1 of the month");
  assert.equal(validateCron("0 9 ? * MON-FRI").warnings.length, 0);
});

test("L = last day of the month, across month lengths and leap years", () => {
  const runs = nextRuns("0 0 L * *", { from, count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-1-31", "2027-2-28", "2027-3-31"]);
  const leap = nextRuns("0 0 L 2 *", { from: new Date(2027, 11, 1), count: 1 }).map(ymd);
  assert.deepEqual(leap, ["2028-2-29"]);
  assert.equal(explainCron("0 0 L * *"), "At 00:00, on the last day of the month");
  assert.equal(parseCron("0 0 L * *").lastDayOfMonth, true);
  assert.equal(parseCron("0 0 15 * *").lastDayOfMonth, undefined);
});

test("L mixed with numbers, and validateCron does not call it impossible", () => {
  assert.equal(explainCron("0 0 15,L * ?"), "At 00:00, on day 15 and the last day of the month");
  assert.equal(matchesCron("0 0 15,L * *", new Date(2027, 0, 15)), true);
  assert.equal(matchesCron("0 0 15,L * *", new Date(2027, 0, 31)), true);
  assert.equal(matchesCron("0 0 15,L * *", new Date(2027, 0, 30)), false);
  const result = validateCron("0 0 L 2 *");
  assert.equal(result.valid, true);
});

test("nL = last given weekday of the month", () => {
  const runs = nextRuns("0 9 * * 5L", { from, count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-1-29", "2027-2-26", "2027-3-26"]);
  assert.equal(explainCron("0 9 * * FRIL"), "At 09:00, the last Friday of the month");
  assert.deepEqual(parseCron("0 9 * * 7L").lastDayOfWeek, [0]);
  assert.equal(matchesCron("0 9 * * 5L", new Date(2027, 0, 22, 9)), false);
});

test("n#k = k-th weekday of the month", () => {
  const runs = nextRuns("0 9 * * FRI#2", { from, count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-1-8", "2027-2-12", "2027-3-12"]);
  assert.equal(explainCron("0 9 * * 1#1"), "At 09:00, the first Monday of the month");
  assert.deepEqual(parseCron("0 9 * * 5#2").nthDayOfWeek, [{ dayOfWeek: 5, nth: 2 }]);
  // 5th Friday only exists in some months.
  const fifth = nextRuns("0 9 * * 5#5", { from, count: 2 }).map(ymd);
  assert.deepEqual(fifth, ["2027-1-29", "2027-4-30"]);
});

test("previousRuns and timezones understand the new tokens", () => {
  const prev = previousRuns("0 0 L * *", { from: new Date(2027, 2, 15), count: 2 }).map(ymd);
  assert.deepEqual(prev, ["2027-2-28", "2027-1-31"]);
  const zoned = nextRunsInTimezone("0 9 * * 5L", {
    timeZone: "Asia/Riyadh", from: new Date("2027-01-01T00:00:00Z"), count: 2,
  }).map((d) => d.toISOString());
  assert.deepEqual(zoned, ["2027-01-29T06:00:00.000Z", "2027-02-26T06:00:00.000Z"]);
});

test("explain with mixed weekday items and seconds field", () => {
  assert.equal(
    explainCron("0 12 * * 1#1,5L"),
    "At 12:00, the last Friday of the month and the first Monday of the month",
  );
  assert.equal(explainCron("0 0 9 L * ?"), "At 09:00, on the last day of the month");
});

test("invalid new tokens give clear errors", () => {
  assert.equal(isValidCron("0 9 * * 5#6"), false);
  assert.equal(isValidCron("0 9 * * 5#0"), false);
  assert.equal(isValidCron("0 9 * * L"), false); // bare L in day-of-week unsupported
  assert.equal(isValidCron("0 9 LW * *"), true); // W supported since Unreleased (see weekday-w.test.js)
  assert.throws(() => parseCron("0 9 * * 5#6"), /must be 1-5/);
  assert.equal(isValidCron("0 9 * 1L *"), false); // only day fields
});

test("CLI --json and version from package.json", () => {
  const bin = fileURLToPath(new URL("../bin/mawid.js", import.meta.url));
  const out = JSON.parse(execFileSync("node", [bin, "next", "0 9 * * FRI#2", "2", "--tz", "Asia/Riyadh", "--json"], { encoding: "utf8" }));
  assert.equal(out.length, 2);
  assert.match(out[0], /T06:00:00\.000Z$/);
  const local = JSON.parse(execFileSync("node", [bin, "prev", "0 0 L * *", "2", "--json"], { encoding: "utf8" }));
  assert.equal(local.length, 2);
  const v = JSON.parse(execFileSync("node", [bin, "validate", "0 0 L * *", "--json"], { encoding: "utf8" }));
  assert.equal(v.valid, true);
  assert.equal(v.explanation, "At 00:00, on the last day of the month");
  const pkg = JSON.parse(execFileSync("node", ["-p", "JSON.stringify(require('./package.json').version)"], { encoding: "utf8" }));
  assert.equal(execFileSync("node", [bin, "--version"], { encoding: "utf8" }).trim(), pkg);
});
