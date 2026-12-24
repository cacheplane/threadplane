// Preload (`node --require`) for commands that start several Playwright runs at
// once, such as `nx run-many -t e2e --parallel`.
//
// Playwright keeps compiled specs in one directory per user and writes them
// without a lock. Two runs that compile the same shared helper can read a
// half-written file, which then fails as "does not provide an export named …".
// Giving each run its own directory removes the race. Workers inherit the
// variable, so one run still shares its cache with its workers.
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

if (
  !process.env.PWTEST_CACHE_DIR &&
  /[\\/]@?playwright[\\/](test[\\/])?cli\.js$/.test(process.argv[1] ?? '')
)
  process.env.PWTEST_CACHE_DIR = mkdtempSync(join(tmpdir(), 'playwright-transform-'));
