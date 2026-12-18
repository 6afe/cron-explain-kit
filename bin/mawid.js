#!/usr/bin/env node
/**
 * mawid CLI (formerly cron-explain-kit)
 *
 *   mawid explain "0 9 * * 1-5"
 *   mawid next "0 9 * * 1-5" 5 [--tz Asia/Riyadh]
 *   mawid validate "0 24 * * MOND"     (prints fix suggestions)
 *   mawid build --minute 0 --hour 9 --dow 1-5
 */
import { readFileSync } from "node:fs";
import {
  explainCron, nextRuns, previousRuns,
  nextRunsInTimezone, previousRunsInTimezone,
  validateCron, buildCron,
} from "../src/index.js";

const VERSION = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const usage = `mawid ${VERSION} — cron expressions in plain words (formerly cron-explain-kit)

Usage:
  mawid explain "<expr>"              Plain-English explanation
  mawid next "<expr>" [count]         Next run times (default 5)
  mawid prev "<expr>" [count]         Previous run times (default 5)
      --tz <IANA zone>                 Read the schedule in this timezone
                                       (e.g. --tz Asia/Riyadh); prints ISO times
      --json                           (next/prev/validate) machine-readable output
  mawid validate "<expr>"             Exit 0 if valid; suggestions if not
  mawid build [--minute v] [--hour v] [--dom v] [--month v] [--dow v]
                                       Build an expression from named parts

Examples:
  mawid explain "0 9 * * 1-5"
  mawid next "0 9 * * 1-5" 3 --tz Asia/Riyadh
  mawid build --minute 0 --hour 9 --dow 1-5`;

const argv = process.argv.slice(2);
const command = argv[0];

if (command === "--version" || command === "-v") {
  console.log(VERSION);
  process.exit(0);
}
if (!command || command === "--help" || command === "-h") {
  console.log(usage);
  process.exit(command ? 0 : 1);
}

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) {
      flags[args[i].slice(2)] = args[i + 1] !== undefined && !args[i + 1].startsWith("--")
        ? args[++i]
        : true;
    } else {
      positional.push(args[i]);
    }
  }
  return { positional, flags };
}

try {
  const { positional, flags } = parseFlags(argv.slice(1));
  const expr = positional[0];

  if (command === "build") {
    const spec = {};
    for (const key of ["second", "minute", "hour", "dom", "month", "dow"]) {
      if (flags[key] !== undefined && flags[key] !== true) spec[key] = flags[key];
    }
    const built = buildCron(spec);
    console.log(built);
    console.log(explainCron(built));
  } else if (!["explain", "next", "prev", "validate"].includes(command) || !expr) {
    console.error(usage);
    process.exit(1);
  } else if (command === "explain") {
    console.log(explainCron(expr));
  } else if (command === "validate") {
    const result = validateCron(expr);
    if (flags.json) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.valid) {
      console.log(`Valid: ${result.explanation}`);
    } else {
      for (const error of result.errors) console.error(`Invalid: ${error}`);
    }
    if (!flags.json) {
      for (const warning of result.warnings) console.log(`Warning: ${warning}`);
      for (const suggestion of result.suggestions) console.log(`Suggestion: ${suggestion}`);
    }
    process.exit(result.valid ? 0 : 1);
  } else {
    const count = positional[1] === undefined ? 5 : Number.parseInt(positional[1], 10);
    if (!Number.isInteger(count) || count < 1) {
      console.error("count must be a positive integer");
      process.exit(1);
    }
    if (flags.tz) {
      const runs = command === "prev"
        ? previousRunsInTimezone(expr, { timeZone: flags.tz, count })
        : nextRunsInTimezone(expr, { timeZone: flags.tz, count });
      if (flags.json) console.log(JSON.stringify(runs.map((d) => d.toISOString())));
      else for (const date of runs) console.log(date.toISOString());
    } else {
      const runs = command === "prev" ? previousRuns : nextRuns;
      const found = runs(expr, { count });
      if (flags.json) console.log(JSON.stringify(found.map((d) => d.toISOString())));
      else for (const date of found) console.log(date.toString());
    }
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
