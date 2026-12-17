#!/usr/bin/env node
/**
 * cron-explain-kit CLI
 *
 *   cron-explain-kit explain "0 9 * * 1-5"
 *   cron-explain-kit next "0 9 * * 1-5" 5
 *   cron-explain-kit validate "0 9 * * 1-5"
 */
import { explainCron, nextRuns, previousRuns, isValidCron } from "../src/index.js";

const [command, expr, countArg] = process.argv.slice(2);

const usage = `cron-explain-kit — explain cron expressions and compute next runs

Usage:
  cron-explain-kit explain "<expr>"        Plain-English explanation
  cron-explain-kit next "<expr>" [count]   Next run times (default 5)
  cron-explain-kit prev "<expr>" [count]   Previous run times (default 5)
  cron-explain-kit validate "<expr>"       Exit 0 if valid, 1 if not

Examples:
  cron-explain-kit explain "0 9 * * 1-5"
  cron-explain-kit next "*/15 * * * *" 4
  cron-explain-kit next "@daily"`;

if (command === "--version" || command === "-v") {
  console.log("1.1.0");
  process.exit(0);
}
if (!command || command === "--help" || command === "-h") {
  console.log(usage);
  process.exit(command ? 0 : 1);
}

if (!["explain", "next", "prev", "validate"].includes(command) || !expr) {
  console.error(usage);
  process.exit(1);
}

try {
  if (command === "explain") {
    console.log(explainCron(expr));
  } else if (command === "validate") {
    if (isValidCron(expr)) {
      console.log(`Valid: ${explainCron(expr)}`);
    } else {
      console.error(`Invalid cron expression: "${expr}"`);
      process.exit(1);
    }
  } else {
    const count = countArg === undefined ? 5 : Number.parseInt(countArg, 10);
    if (!Number.isInteger(count) || count < 1) {
      console.error("count must be a positive integer");
      process.exit(1);
    }
    const runs = command === "prev" ? previousRuns : nextRuns;
    for (const date of runs(expr, { count })) {
      console.log(date.toString());
    }
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
