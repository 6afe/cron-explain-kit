// Regression: `--version` must print package.json's version and exit 0
// (several CLIs used to reject it, print help, or report a stale version).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
test('CLI --version matches package.json', () => {
  const out = execFileSync(process.execPath,
    [new URL('../bin/mawid.js', import.meta.url).pathname, '--version'], { encoding: 'utf8' });
  assert.equal(out.trim(), pkg.version);
});
