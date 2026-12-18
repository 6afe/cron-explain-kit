import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseCron,
  isValidCron,
  explainCron,
  nextRuns,
  matchesCron,
} from "../src/index.js";

/* ------------------------------ parseCron ------------------------------ */

test("parseCron parses a basic weekday expression", () => {
  assert.deepEqual(parseCron("0 9 * * 1-5"), {
    minute: [0],
    hour: [9],
    dayOfMonth: Array.from({ length: 31 }, (_, i) => i + 1),
    month: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    dayOfWeek: [1, 2, 3, 4, 5],
  });
});

test("parseCron expands steps", () => {
  assert.deepEqual(parseCron("*/15 * * * *").minute, [0, 15, 30, 45]);
  assert.deepEqual(parseCron("0 9-17/2 * * *").hour, [9, 11, 13, 15, 17]);
});

test("parseCron expands lists and sorts", () => {
  assert.deepEqual(parseCron("30,0,15 * * * *").minute, [0, 15, 30]);
  assert.deepEqual(parseCron("0 0 1,15 * *").dayOfMonth, [1, 15]);
});

test("parseCron deduplicates overlapping values", () => {
  assert.deepEqual(parseCron("0,0,*/30 * * * *").minute, [0, 30]);
});

test("parseCron understands month and weekday names", () => {
  assert.deepEqual(parseCron("0 0 * JAN-MAR *").month, [1, 2, 3]);
  assert.deepEqual(parseCron("0 0 * * MON-FRI").dayOfWeek, [1, 2, 3, 4, 5]);
  assert.deepEqual(parseCron("0 0 * dec sun").month, [12]);
  assert.deepEqual(parseCron("0 0 * dec sun").dayOfWeek, [0]);
});

test("parseCron treats day-of-week 7 as Sunday", () => {
  assert.deepEqual(parseCron("0 0 * * 7").dayOfWeek, [0]);
  assert.deepEqual(parseCron("0 0 * * 5-7").dayOfWeek, [0, 5, 6]);
});

test("parseCron supports single-value steps like 2/5", () => {
  assert.deepEqual(parseCron("2/20 * * * *").minute, [2, 22, 42]);
});

test("parseCron expands shortcuts", () => {
  assert.deepEqual(parseCron("@daily"), parseCron("0 0 * * *"));
  assert.deepEqual(parseCron("@midnight"), parseCron("0 0 * * *"));
  assert.deepEqual(parseCron("@hourly"), parseCron("0 * * * *"));
  assert.deepEqual(parseCron("@weekly"), parseCron("0 0 * * 0"));
  assert.deepEqual(parseCron("@monthly"), parseCron("0 0 1 * *"));
  assert.deepEqual(parseCron("@yearly"), parseCron("0 0 1 1 *"));
});

test("parseCron tolerates extra whitespace", () => {
  assert.deepEqual(parseCron("  0   9 *  *   1 "), parseCron("0 9 * * 1"));
});

test("parseCron rejects wrong field counts", () => {
  assert.throws(() => parseCron("* * * *"), /expected 5 fields/);
  assert.throws(() => parseCron("* * * * * * *"), /expected 5 fields/);
  assert.throws(() => parseCron(""), /non-empty/);
  assert.throws(() => parseCron(null), /non-empty/);
});

test("parseCron rejects out-of-range values with field names", () => {
  assert.throws(() => parseCron("60 * * * *"), /minute value 60 is out of range/);
  assert.throws(() => parseCron("* 24 * * *"), /hour value 24/);
  assert.throws(() => parseCron("* * 0 * *"), /day-of-month value 0/);
  assert.throws(() => parseCron("* * * 13 *"), /month value 13/);
  assert.throws(() => parseCron("* * * * 8"), /day-of-week value 8/);
});

test("parseCron rejects malformed ranges, steps, and names", () => {
  assert.throws(() => parseCron("5-2 * * * *"), /starts after it ends/);
  assert.throws(() => parseCron("*/0 * * * *"), /positive integer/);
  assert.throws(() => parseCron("*/x * * * *"), /positive integer/);
  assert.throws(() => parseCron("abc * * * *"), /not a valid minute/);
  assert.throws(() => parseCron("0 0 * FOO *"), /not a valid month/);
  assert.throws(() => parseCron("0,,1 * * * *"), /empty item/);
  assert.throws(() => parseCron("@reboot"), /unknown shortcut/);
});

/* ----------------------------- isValidCron ----------------------------- */

test("isValidCron returns booleans instead of throwing", () => {
  assert.equal(isValidCron("0 9 * * 1-5"), true);
  assert.equal(isValidCron("@weekly"), true);
  assert.equal(isValidCron("99 * * * *"), false);
  assert.equal(isValidCron("not cron"), false);
  assert.equal(isValidCron(undefined), false);
});

/* ----------------------------- explainCron ----------------------------- */

test("explainCron explains weekday mornings", () => {
  assert.equal(explainCron("0 9 * * 1-5"), "At 09:00, Monday through Friday");
});

test("explainCron explains step minutes", () => {
  assert.equal(explainCron("*/15 * * * *"), "Every 15 minutes");
  assert.equal(explainCron("* * * * *"), "Every minute");
});

test("explainCron explains daily and shortcuts", () => {
  assert.equal(explainCron("30 4 * * *"), "At 04:30, every day");
  assert.equal(explainCron("@daily"), "At 00:00, every day");
  assert.equal(explainCron("@hourly"), "At minute 0 past every hour");
  assert.equal(explainCron("@weekly"), "At 00:00, Sunday");
});

test("explainCron explains day-of-month lists", () => {
  assert.equal(
    explainCron("0 0 1,15 * *"),
    "At 00:00, on day 1 and 15 of the month",
  );
});

test("explainCron explains months by name", () => {
  assert.equal(
    explainCron("0 0 1 1 *"),
    "At 00:00, on day 1 of the month, in January",
  );
  assert.equal(
    explainCron("0 12 * 6-8 *"),
    "At 12:00, every day, in June through August",
  );
});

test("explainCron surfaces the DOM/DOW OR rule", () => {
  assert.equal(
    explainCron("0 0 1 * 1"),
    "At 00:00, on day 1 of the month or Monday",
  );
});

test("explainCron explains multiple times", () => {
  assert.equal(explainCron("0,30 9 * * *"), "At 09:00 and 09:30, every day");
  assert.equal(explainCron("15 * * * *"), "At minute 15 past every hour");
});

/* ------------------------------ matchesCron ---------------------------- */

// 2026-12-16 is a Wednesday.
const wed = (h, m) => new Date(2026, 11, 16, h, m);

test("matchesCron matches exact minute/hour", () => {
  assert.equal(matchesCron("0 9 * * *", wed(9, 0)), true);
  assert.equal(matchesCron("0 9 * * *", wed(9, 1)), false);
  assert.equal(matchesCron("0 9 * * *", wed(10, 0)), false);
});

test("matchesCron ignores seconds", () => {
  const date = wed(9, 0);
  date.setSeconds(45);
  assert.equal(matchesCron("0 9 * * *", date), true);
});

test("matchesCron respects weekday ranges", () => {
  assert.equal(matchesCron("0 9 * * 1-5", wed(9, 0)), true); // Wednesday
  const saturday = new Date(2026, 11, 19, 9, 0);
  assert.equal(matchesCron("0 9 * * 1-5", saturday), false);
});

test("matchesCron applies DOM/DOW OR semantics", () => {
  // 2026-12-16 is Wednesday the 16th: matches via DOW, not DOM.
  assert.equal(matchesCron("0 0 1 * 3", wed(0, 0)), true);
  // 2026-12-01 is a Tuesday: matches via DOM, not DOW.
  assert.equal(matchesCron("0 0 1 * 3", new Date(2026, 11, 1, 0, 0)), true);
  // 2026-12-02 is a Wednesday... wait, Dec 2 2026 is Wednesday too; use Dec 3 (Thursday).
  assert.equal(matchesCron("0 0 1 * 3", new Date(2026, 11, 3, 0, 0)), false);
});

test("matchesCron with only DOM restricted requires DOM", () => {
  assert.equal(matchesCron("0 0 16 * *", wed(0, 0)), true);
  assert.equal(matchesCron("0 0 15 * *", wed(0, 0)), false);
});

/* ------------------------------- nextRuns ------------------------------ */

test("nextRuns finds the next daily run", () => {
  const [next] = nextRuns("30 4 * * *", {
    from: new Date(2026, 11, 16, 10, 0),
    count: 1,
  });
  assert.deepEqual(next, new Date(2026, 11, 17, 4, 30));
});

test("nextRuns is strictly after `from`", () => {
  const [next] = nextRuns("0 9 * * *", {
    from: new Date(2026, 11, 16, 9, 0),
    count: 1,
  });
  assert.deepEqual(next, new Date(2026, 11, 17, 9, 0));
});

test("nextRuns steps every 15 minutes across hours", () => {
  const runs = nextRuns("*/15 * * * *", {
    from: new Date(2026, 11, 16, 9, 7),
    count: 4,
  });
  assert.deepEqual(runs, [
    new Date(2026, 11, 16, 9, 15),
    new Date(2026, 11, 16, 9, 30),
    new Date(2026, 11, 16, 9, 45),
    new Date(2026, 11, 16, 10, 0),
  ]);
});

test("nextRuns skips weekends for weekday schedules", () => {
  // Friday 2026-12-18 10:00 -> next weekday 09:00 is Monday 2026-12-21.
  const [next] = nextRuns("0 9 * * 1-5", {
    from: new Date(2026, 11, 18, 10, 0),
    count: 1,
  });
  assert.deepEqual(next, new Date(2026, 11, 21, 9, 0));
});

test("nextRuns handles month and year boundaries", () => {
  const [next] = nextRuns("0 0 1 1 *", {
    from: new Date(2026, 11, 16, 12, 0),
    count: 1,
  });
  assert.deepEqual(next, new Date(2027, 0, 1, 0, 0));
});

test("nextRuns finds Feb 29 across leap years", () => {
  const runs = nextRuns("0 0 29 2 *", {
    from: new Date(2026, 0, 1),
    count: 2,
  });
  assert.deepEqual(runs, [new Date(2028, 1, 29), new Date(2032, 1, 29)]);
});

test("nextRuns applies DOM/DOW OR rule", () => {
  // "0 0 1 * 1": runs on the 1st AND every Monday (either matches).
  // From Wed 2026-12-16, next are Mon Dec 21, Mon Dec 28, Fri Jan 1.
  const runs = nextRuns("0 0 1 * 1", {
    from: new Date(2026, 11, 16, 12, 0),
    count: 3,
  });
  assert.deepEqual(runs, [
    new Date(2026, 11, 21, 0, 0),
    new Date(2026, 11, 28, 0, 0),
    new Date(2027, 0, 1, 0, 0),
  ]);
});

test("nextRuns supports shortcuts and named fields", () => {
  const [daily] = nextRuns("@daily", {
    from: new Date(2026, 11, 16, 12, 0),
    count: 1,
  });
  assert.deepEqual(daily, new Date(2026, 11, 17, 0, 0));

  const [named] = nextRuns("0 9 * * MON", {
    from: new Date(2026, 11, 16, 12, 0), // Wednesday
    count: 1,
  });
  assert.deepEqual(named, new Date(2026, 11, 21, 9, 0)); // Monday
});

test("nextRuns returns ascending zero-second dates", () => {
  const runs = nextRuns("0 */6 * * *", {
    from: new Date(2026, 11, 16, 1, 30, 45),
    count: 5,
  });
  for (const run of runs) assert.equal(run.getSeconds(), 0);
  for (let i = 1; i < runs.length; i++) assert.ok(runs[i] > runs[i - 1]);
  assert.deepEqual(runs[0], new Date(2026, 11, 16, 6, 0));
});

test("nextRuns rejects impossible schedules", () => {
  assert.throws(
    () => nextRuns("0 0 30 2 *", { from: new Date(2026, 0, 1), count: 1 }),
    /no run time found within 5 years/,
  );
});

test("nextRuns validates options", () => {
  assert.throws(() => nextRuns("* * * * *", { count: 0 }), TypeError);
  assert.throws(() => nextRuns("* * * * *", { from: "nope" }), TypeError);
});

test("every nextRuns result satisfies matchesCron", () => {
  const expr = "17 3,15 2,20 * 2,4";
  const runs = nextRuns(expr, { from: new Date(2026, 0, 1), count: 10 });
  assert.equal(runs.length, 10);
  for (const run of runs) assert.equal(matchesCron(expr, run), true);
});

/* --------------------------------- CLI --------------------------------- */

const cli = fileURLToPath(new URL("../bin/cron-explain-kit.js", import.meta.url));

test("CLI explain prints the explanation", () => {
  const out = execFileSync("node", [cli, "explain", "0 9 * * 1-5"], {
    encoding: "utf8",
  });
  assert.equal(out.trim(), "At 09:00, Monday through Friday");
});

test("CLI next prints the requested number of runs", () => {
  const out = execFileSync("node", [cli, "next", "@daily", "3"], {
    encoding: "utf8",
  });
  assert.equal(out.trim().split("\n").length, 3);
});

test("CLI validate exits non-zero for invalid expressions", () => {
  assert.throws(
    () => execFileSync("node", [cli, "validate", "99 * * * *"], { encoding: "utf8" }),
    (error) => error.status === 1,
  );
  const out = execFileSync("node", [cli, "validate", "0 9 * * *"], {
    encoding: "utf8",
  });
  assert.match(out, /^Valid:/);
});
