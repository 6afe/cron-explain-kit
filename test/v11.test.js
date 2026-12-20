import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseCron, explainCron, nextRuns, nextRun, previousRuns,
  matchesCron, isValidCron,
} from "../src/index.js";

test("6-field seconds expressions parse and match", () => {
  assert.deepEqual(parseCron("30 * * * * *").second, [30]);
  assert.equal(parseCron("0 9 * * *").second, undefined);
  assert.equal(isValidCron("*/10 * * * * *"), true);
  assert.equal(isValidCron("60 * * * * *"), false);
  assert.equal(matchesCron("30 0 9 * * *", new Date(2026, 0, 5, 9, 0, 30)), true);
  assert.equal(matchesCron("30 0 9 * * *", new Date(2026, 0, 5, 9, 0, 31)), false);
  assert.match(explainCron("30 0 9 * * 1-5"), /second 30/);
});

test("nextRuns resolves seconds", () => {
  const runs = nextRuns("*/20 * * * * *", {
    from: new Date(2026, 0, 5, 9, 0, 7), count: 3,
  });
  assert.deepEqual(runs.map((d) => d.getSeconds()), [20, 40, 0]);
  assert.equal(runs[2].getMinutes(), 1);
});

test("previousRuns mirrors nextRuns", () => {
  const from = new Date(2026, 0, 5, 10, 30, 0); // Monday
  const prev = previousRuns("0 9 * * 1-5", { from, count: 3 });
  assert.deepEqual(prev.map((d) => d.getDate()), [5, 2, 1]); // Mon, Fri, Thu
  assert.ok(prev.every((d) => d.getHours() === 9 && d < from));
  // strictly before: exact run time is excluded
  const exact = previousRuns("0 9 * * *", { from: new Date(2026, 0, 5, 9, 0, 0), count: 1 });
  assert.equal(exact[0].getDate(), 4);
  // Feb 29 backwards
  const leap = previousRuns("0 0 29 2 *", { from: new Date(2026, 5, 1), count: 1 });
  assert.equal(leap[0].getFullYear(), 2024);
});

test("nextRun singular + CLI prev/--version", () => {
  assert.ok(nextRun("@daily", { from: new Date(2026, 0, 5, 12) }) instanceof Date);
  const bin = fileURLToPath(new URL("../bin/cron-explain-kit.js", import.meta.url));
  const out = execFileSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
  assert.equal(out.trim(), JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
  const prev = execFileSync(process.execPath, [bin, "prev", "0 9 * * *", "2"],
    { encoding: "utf8" });
  assert.equal(prev.trim().split("\n").length, 2);
});
