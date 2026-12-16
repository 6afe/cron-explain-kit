# Contributing

Thanks for your interest in cron-explain-kit!

## Development

No dependencies to install:

```bash
npm test   # node --test
node bin/cron-explain-kit.js explain "0 9 * * 1-5"
```

## Guidelines

- Keep the library zero-dependency and ESM-only.
- Every behavior change needs a test in `test/`. Cron edge cases
  (leap years, month lengths, the DOM/DOW OR rule) especially.
- Semantics follow Vixie cron / Linux crontab. If you think a case
  diverges, open an issue with the expression and the expected
  behavior, citing crontab documentation where possible.
- Update `src/index.d.ts`, the README API table, and `CHANGELOG.md`
  when you change the public API.

## Issues

Bug reports with a minimal expression + `from` date that reproduces
the problem are the fastest to fix.
