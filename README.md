# cron-explain-kit

Parse cron expressions, explain them in plain English, and compute next
run times. Zero dependencies, ESM, TypeScript types included, works in
Node ≥ 18 and in browsers.

```js
import { explainCron, nextRuns } from "cron-explain-kit";

explainCron("0 9 * * 1-5");
// "At 09:00, Monday through Friday"

nextRuns("0 9 * * 1-5", { count: 3 });
// [Date, Date, Date] — the next three weekday 09:00s (local time)
```

## Install

```bash
npm install cron-explain-kit
```

## Why?

Cron expressions are compact and cryptic. Two things bite everyone:

1. **Reading them.** Is `0 0 1 * 1` "the 1st, if it's a Monday"? No —
   in Vixie cron (Linux crontab), when both day-of-month and
   day-of-week are restricted, the job runs when **either** matches:
   the 1st of the month *and* every Monday. `explainCron` says so
   out loud: `"At 00:00, on day 1 of the month or Monday"`.
2. **Computing next runs** correctly across month lengths, leap
   years (Feb 29), and that same OR rule. `nextRuns` handles it with
   smart stepping — no minute-by-minute crawl over years.

## Usage

```js
import {
  parseCron,
  isValidCron,
  explainCron,
  nextRuns,
  matchesCron,
} from "cron-explain-kit";

parseCron("*/15 9-17 * * MON-FRI");
// {
//   minute: [0, 15, 30, 45],
//   hour: [9, 10, 11, 12, 13, 14, 15, 16, 17],
//   dayOfMonth: [1, 2, ..., 31],
//   month: [1, 2, ..., 12],
//   dayOfWeek: [1, 2, 3, 4, 5]
// }

isValidCron("0 9 * * 1-5");   // true
isValidCron("99 * * * *");    // false

explainCron("*/15 * * * *");  // "Every 15 minutes"
explainCron("30 4 1,15 * *"); // "At 04:30, on day 1 and 15 of the month"
explainCron("@weekly");       // "At 00:00, Sunday"

nextRuns("0 0 29 2 *", { from: new Date(2026, 0, 1), count: 2 });
// [2028-02-29T00:00, 2032-02-29T00:00] (local time)

matchesCron("0 9 * * 1-5", new Date()); // boolean, seconds ignored
```

## API

| Function | Description |
| --- | --- |
| `parseCron(expr)` | Structured fields: `{ minute, hour, dayOfMonth, month, dayOfWeek }`, each a sorted number array (day-of-week 0 = Sunday). Throws a descriptive `Error` on invalid input. |
| `isValidCron(expr)` | `true`/`false`, never throws. |
| `explainCron(expr)` | Plain-English sentence describing the schedule. |
| `nextRuns(expr, { from, count })` | Next `count` (default 5) run times strictly after `from` (default now), as `Date[]` in local time. Throws if none exists within ~5 years. |
| `matchesCron(expr, date)` | Whether `date` matches (seconds ignored, local time). |

## Cron syntax

Five fields: `minute hour day-of-month month day-of-week`.

| Field | Range | Names |
| --- | --- | --- |
| minute | 0–59 | — |
| hour | 0–23 | — |
| day-of-month | 1–31 | — |
| month | 1–12 | `JAN`–`DEC` |
| day-of-week | 0–7 (0 and 7 = Sunday) | `SUN`–`SAT` |

Each field supports:

| Syntax | Meaning | Example |
| --- | --- | --- |
| `*` | every value | `* * * * *` |
| `*/n` | every n-th value | `*/15 * * * *` |
| `a-b` | range | `0 9 * * 1-5` |
| `a-b/n` | range with step | `0 9-17/2 * * *` |
| `a,b,c` | list | `0 0 1,15 * *` |
| `a/n` | from a to max, step n | `2/20 * * * *` |

Shortcuts: `@hourly`, `@daily`, `@midnight`, `@weekly`, `@monthly`,
`@yearly`, `@annually`.

### Semantics notes

- **Local time**, like system cron. There is no timezone option in
  v1.0.0 — convert before/after if you need UTC schedules.
- **DOM/DOW OR rule**: if both day-of-month and day-of-week are
  restricted (not `*`), a day matches when either field matches.
- Seconds-level (6-field) expressions and `@reboot` are not supported;
  they throw a clear error.

## CLI

```bash
npx cron-explain-kit explain "0 9 * * 1-5"
# At 09:00, Monday through Friday

npx cron-explain-kit next "*/15 * * * *" 4
# next four run times, one per line

npx cron-explain-kit validate "0 9 * * 1-5"
# Valid: At 09:00, Monday through Friday   (exit code 0)
```

## Demo

Open [`examples/demo.html`](examples/demo.html) via any static server
(e.g. `npx serve .`) to try expressions in the browser.

## Development

```bash
npm test   # node --test, no dependencies to install
```

## License

[MIT](LICENSE)

## What's new in 1.1.0

Optional leading seconds field (`"30 0 9 * * 1-5"` = 09:00:30 on
weekdays), plus `previousRuns(expr, { from, count })` and
`nextRun(expr)`. Five-field expressions behave exactly as before.
