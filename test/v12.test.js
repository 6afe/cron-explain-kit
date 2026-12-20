import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  nextRunsInTimezone,
  previousRunsInTimezone,
  matchesCronInTimezone,
  validateCron,
  buildCron,
} from "../src/index.js";

const iso = (dates) => dates.map((d) => d.toISOString());

test("nextRunsInTimezone reads the schedule in the given zone", () => {
  // 09:00 in Asia/Riyadh (UTC+3) is 06:00Z; Dec 17 2026 is a Thursday.
  assert.deepEqual(
    iso(nextRunsInTimezone("0 9 * * 1-5", {
      timeZone: "Asia/Riyadh", from: "2026-12-17T00:00:00Z", count: 3,
    })),
    ["2026-12-17T06:00:00.000Z", "2026-12-18T06:00:00.000Z", "2026-12-21T06:00:00.000Z"],
  );
  assert.deepEqual(
    iso(previousRunsInTimezone("0 9 * * *", {
      timeZone: "Asia/Riyadh", from: "2026-12-17T00:00:00Z", count: 2,
    })),
    ["2026-12-16T06:00:00.000Z", "2026-12-15T06:00:00.000Z"],
  );
  assert.equal(matchesCronInTimezone("0 9 * * *", "2026-12-17T06:00:00Z", "Asia/Riyadh"), true);
  assert.equal(matchesCronInTimezone("0 9 * * *", "2026-12-17T06:00:00Z", "UTC"), false);
});

test("timezone runs handle DST gaps and fall-back ambiguity", () => {
  // 2026-03-08: America/New_York springs forward, 02:30 never occurs.
  assert.deepEqual(
    iso(nextRunsInTimezone("30 2 * * *", {
      timeZone: "America/New_York", from: "2026-03-07T12:00:00Z", count: 2,
    })),
    ["2026-03-09T06:30:00.000Z", "2026-03-10T06:30:00.000Z"],
  );
  // 2026-11-01: fall back, 01:30 occurs twice; fire once (first).
  assert.deepEqual(
    iso(nextRunsInTimezone("30 1 * * *", {
      timeZone: "America/New_York", from: "2026-10-31T12:00:00Z", count: 2,
    })),
    ["2026-11-01T05:30:00.000Z", "2026-11-02T06:30:00.000Z"],
  );
  assert.throws(
    () => nextRunsInTimezone("0 9 * * *", { timeZone: "Mars/Olympus" }),
    /unknown timezone/,
  );
  assert.throws(() => nextRunsInTimezone("0 9 * * *", {}), /timeZone/);
});

test("validateCron suggests fixes instead of just failing", () => {
  const bad = validateCron("0 24 * * MOND");
  assert.equal(bad.valid, false);
  assert.match(bad.suggestions.join("\n"), /closest valid value is 23/);
  assert.match(bad.suggestions.join("\n"), /did you mean "MON"/);
  assert.match(bad.suggestions.join("\n"), /closest valid expression: "0 23 \* \* MON"/);

  assert.equal(validateCron("0 0 30 2 *").valid, false); // Feb 30 never occurs
  assert.match(validateCron("0 0 30 2 *").errors.join(" "), /never occur/);
  assert.equal(validateCron("0 0 29 2 *").valid, true); // leap day is fine

  const orRule = validateCron("0 0 1 * 1");
  assert.equal(orRule.valid, true);
  assert.match(orRule.warnings.join(" "), /OR rule/);
  assert.equal(orRule.explanation, "At 00:00, on day 1 of the month or Monday");

  assert.match(validateCron("0 9 * *").suggestions.join(" "), /missing a field/);
  assert.match(validateCron("@dally").suggestions.join(" "), /did you mean "@daily"/);
  assert.match(validateCron("*/1 * * * *").warnings.join(" "), /redundant/);
  assert.match(validateCron("0 17-9 * * *").suggestions.join(" "), /did you mean "9-17"/);
  assert.equal(validateCron("").valid, false);
  assert.equal(validateCron(42).valid, false);
});

test("buildCron builds and validates expressions from named parts", () => {
  assert.equal(buildCron({ minute: 0, hour: 9, dayOfWeek: "1-5" }), "0 9 * * 1-5");
  assert.equal(
    buildCron({ minute: { every: 15 }, hour: { from: 9, to: 17, step: 2 }, dom: [1, 15] }),
    "*/15 9-17/2 1,15 * *",
  );
  assert.equal(buildCron({ second: 30, minute: 0, hour: 9, dow: "MON-FRI" }), "30 0 9 * * MON-FRI");
  assert.equal(buildCron(), "* * * * *");
  assert.throws(() => buildCron({ hour: 24 }), /hour must be an integer between 0 and 23/);
  assert.throws(() => buildCron({ minute: "99" }), /out of range/);
});

test("mawid CLI: --tz, validate suggestions, build, legacy alias", () => {
  const bin = fileURLToPath(new URL("../bin/mawid.js", import.meta.url));
  const legacy = fileURLToPath(new URL("../bin/cron-explain-kit.js", import.meta.url));
  const next = execFileSync("node", [bin, "next", "0 9 * * *", "1", "--tz", "Asia/Riyadh"], { encoding: "utf8" });
  assert.match(next.trim(), /T06:00:00\.000Z$/);
  const built = execFileSync("node", [bin, "build", "--minute", "0", "--hour", "9", "--dow", "1-5"], { encoding: "utf8" });
  assert.match(built, /^0 9 \* \* 1-5\n/);
  assert.equal(execFileSync("node", [legacy, "--version"], { encoding: "utf8" }).trim(), JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
  assert.throws(
    () => execFileSync("node", [bin, "validate", "0 24 * * *"], { encoding: "utf8" }),
    (error) => /Suggestion:/.test(error.stdout),
  );
});
