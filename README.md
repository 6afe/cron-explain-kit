# mawid · موعد

> **mawid** (موعد, "appointment") — cron expressions in plain words.
> Formerly `cron-explain-kit`; same API, new name. The old package name
> and `cron-explain-kit` CLI alias still work, but new installs should
> use `mawid`.

Parse cron expressions, explain them in plain English, and compute next
run times. Zero dependencies, ESM, TypeScript types included, works in
Node ≥ 18 and in browsers.

```js
import { explainCron, nextRuns } from "mawid";

explainCron("0 9 * * 1-5");
// "At 09:00, Monday through Friday"

nextRuns("0 9 * * 1-5", { count: 3 });
// [Date, Date, Date] — the next three weekday 09:00s (local time)
```

## Install

```bash
npm install mawid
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
} from "mawid";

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
| `nextRunsInTimezone(expr, { timeZone, from, count })` | Next runs read in an IANA timezone (e.g. `"Asia/Riyadh"`), DST-aware. Also `previousRunsInTimezone`, `matchesCronInTimezone`. |
| `validateCron(expr)` | Never throws: `{ valid, errors, warnings, suggestions, explanation }` — fix suggestions for typos, out-of-range values, impossible dates (Feb 30), and the DOM/DOW OR rule. |
| `buildCron(spec)` | Build an expression from named parts: `buildCron({ minute: 0, hour: 9, dow: "1-5" })` → `"0 9 * * 1-5"`. Fields accept numbers, strings, arrays, `{ every }`, `{ from, to, step }`. |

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
| `?` | "no specific value" in day-of-month / day-of-week (same as `*`; Quartz, Spring, AWS style) | `0 9 ? * MON-FRI` |
| `L` | last day of the month (day-of-month only) | `0 0 L * *` |
| `nL` | last weekday n of the month (day-of-week only) | `0 9 * * 5L` = last Friday |
| `n#k` | k-th (1–5) weekday n of the month (day-of-week only) | `0 9 * * FRI#2` = second Friday |
| `nW` | weekday (Mon–Fri) nearest day n, never crossing into a neighbouring month (day-of-month only) | `0 9 15W * ?` = weekday nearest the 15th |
| `LW` | last weekday (Mon–Fri) of the month (day-of-month only) | `0 9 LW * ?` |

Shortcuts: `@hourly`, `@daily`, `@midnight`, `@weekly`, `@monthly`,
`@yearly`, `@annually`.

### Semantics notes

- **Local time** by default, like system cron. For a specific IANA
  timezone use `nextRunsInTimezone` (below) — DST gaps are skipped
  and ambiguous fall-back times fire once.
- **DOM/DOW OR rule**: if both day-of-month and day-of-week are
  restricted (not `*`), a day matches when either field matches.
- Seconds-level (6-field) expressions are supported; `@reboot` is
  not and throws a clear error.

## CLI

```bash
npx mawid explain "0 9 * * 1-5"
# At 09:00, Monday through Friday

npx mawid next "*/15 * * * *" 4
# next four run times, one per line

npx mawid validate "0 9 * * 1-5"
# Valid: At 09:00, Monday through Friday   (exit code 0)

npx mawid validate "0 24 * * MOND"
# Invalid: hour value 24 is out of range (0-23)
# Suggestion: closest valid expression: "0 23 * * MON" (At 23:00, Monday)

npx mawid next "0 9 * * 1-5" 3 --tz Asia/Riyadh
# next three weekday 09:00s in Riyadh, as ISO instants

npx mawid build --minute 0 --hour 9 --dow 1-5
# 0 9 * * 1-5
```

## Timezones

```js
import { nextRunsInTimezone, validateCron, buildCron } from "mawid";

nextRunsInTimezone("0 9 * * 1-5", { timeZone: "Asia/Riyadh", count: 3 });
// weekday 09:00 in Riyadh, wherever your server lives

validateCron("0 0 30 2 *").errors;
// ["this date can never occur (e.g. February 30), so the job would never run"]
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

## What's new in 1.3.0

Quartz/Spring/AWS-style day tokens `?`, `L`, `5L` and `FRI#2` in
parse / explain / match / next runs (incl. timezones). (`W` / `LW`
landed after 1.3.0 — see the table above.) CLI: `--json` for next/prev/validate, and
`--version` now reads package.json. Tests now run on Windows paths with spaces.

## What's new in 1.2.0

**Rebrand: `cron-explain-kit` is now `mawid`** (the old CLI name
remains as an alias). New: timezone-aware runs
(`nextRunsInTimezone` / `previousRunsInTimezone` /
`matchesCronInTimezone`, DST-aware), `validateCron` with fix
suggestions and impossible-date detection, and `buildCron` for
building expressions from named parts. CLI gains `--tz`,
suggestion-printing `validate`, and `build`.
