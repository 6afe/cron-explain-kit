# Changelog

## 1.0.0

- Initial release.
- `parseCron` with `*`, `*/n`, ranges, range steps, lists, single-value
  steps (`2/20`), `JAN`-`DEC` / `SUN`-`SAT` names, day-of-week 7 as
  Sunday, and `@hourly` / `@daily` / `@midnight` / `@weekly` /
  `@monthly` / `@yearly` / `@annually` shortcuts. Descriptive errors
  for invalid input.
- `isValidCron` boolean check.
- `explainCron` plain-English explanations, including surfacing the
  day-of-month/day-of-week OR rule.
- `nextRuns` with Vixie cron semantics, smart stepping, leap-year
  (Feb 29) handling, and a ~5-year search cap per run.
- `matchesCron` for testing a date against an expression.
- `cron-explain-kit` CLI: `explain`, `next`, `validate`.
- TypeScript types, browser demo, 40 tests, CI on Node 18/20/22.
