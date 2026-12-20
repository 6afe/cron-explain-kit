import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseCron, isValidCron, explainCron, matchesCron, nextRuns, previousRuns,
  nextRunsInTimezone, validateCron, buildCron,
} from "../src/index.js";

const ymd = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

test("nW = weekday (Mon-Fri) nearest day n, never crossing the month", () => {
  // 2027-04-15 Thu (itself), 2027-05-15 Sat -> Fri 14, 2027-06-15 Tue.
  const runs = nextRuns("0 9 15W * ?", { from: new Date(2027, 3, 1), count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-4-15", "2027-5-14", "2027-6-15"]);
  // Sunday the 15th -> Monday the 16th.
  assert.equal(matchesCron("0 9 15W * ?", new Date(2027, 7, 16, 9)), true);
  assert.equal(matchesCron("0 9 15W * ?", new Date(2027, 7, 15, 9)), false);
  // Saturday the 1st -> Monday the 3rd, not the previous month's Friday.
  const first = nextRuns("0 9 1W 5 ?", { from: new Date(2027, 0, 1), count: 1 }).map(ymd);
  assert.deepEqual(first, ["2027-5-3"]);
  // Sunday the 31st -> Friday the 29th, not the next month's Monday.
  const last = nextRuns("0 9 31W 1 ?", { from: new Date(2027, 0, 1), count: 1 }).map(ymd);
  assert.deepEqual(last, ["2027-1-29"]);
});

test("nW in a month without day n simply does not fire that month", () => {
  // February has no 31st: Jan 31 2027 (Sun) -> Fri 29, then Mar 31, May 31.
  const runs = nextRuns("0 9 31W * ?", { from: new Date(2027, 0, 1), count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-1-29", "2027-3-31", "2027-5-31"]);
  assert.equal(validateCron("0 9 31W 2 ?").valid, false); // can never occur
  assert.equal(validateCron("0 9 29W 2 ?").valid, true); // leap years
});

test("LW = last weekday of the month", () => {
  // Jan 31 2027 Sun -> Fri 29; Feb 28 Sun -> Fri 26; Mar 31 Wed -> itself.
  const runs = nextRuns("0 9 LW * ?", { from: new Date(2027, 0, 1), count: 3 }).map(ymd);
  assert.deepEqual(runs, ["2027-1-29", "2027-2-26", "2027-3-31"]);
  const prev = previousRuns("0 9 LW * ?", { from: new Date(2027, 2, 15), count: 2 }).map(ymd);
  assert.deepEqual(prev, ["2027-2-26", "2027-1-29"]);
  assert.equal(parseCron("0 9 LW * ?").lastWeekdayOfMonth, true);
  assert.equal(parseCron("0 9 15 * ?").lastWeekdayOfMonth, undefined);
});

test("W tokens parse, explain, build and work in timezones", () => {
  assert.deepEqual(parseCron("0 9 15W,1W * ?").nearestWeekday, [1, 15]);
  assert.equal(explainCron("0 9 15W * ?"), "At 09:00, on the weekday nearest day 15 of the month");
  assert.equal(explainCron("0 9 LW * ?"), "At 09:00, on the last weekday of the month");
  assert.equal(
    explainCron("0 9 1,15W,LW * ?"),
    "At 09:00, on day 1, the weekday nearest day 15, and the last weekday of the month",
  );
  assert.equal(buildCron({ minute: 0, hour: 9, dayOfMonth: "15W", dayOfWeek: "?" }), "0 9 15W * ?");
  const zoned = nextRunsInTimezone("0 9 15W * ?", {
    timeZone: "Asia/Riyadh", from: new Date("2027-05-01T00:00:00Z"), count: 1,
  }).map((d) => d.toISOString());
  assert.deepEqual(zoned, ["2027-05-14T06:00:00.000Z"]); // Fri 14 May, 09:00 Riyadh
});

test("malformed W tokens give clear errors", () => {
  assert.equal(isValidCron("0 9 W * *"), false); // bare W
  assert.equal(isValidCron("0 9 32W * *"), false); // out of range
  assert.equal(isValidCron("0 9 0W * *"), false);
  assert.equal(isValidCron("0 9 * * 5W"), false); // day-of-month only
  assert.equal(isValidCron("0 9 15W-20W * *"), false); // no W ranges
  assert.throws(() => parseCron("0 9 W * *"), /W must be "LW"/);
});
