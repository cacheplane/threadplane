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

if (/[\\/]@?playwright[\\/](test[\\/])?cli\.js$/.test(process.argv[1] ?? '')) {
  process.env.PWTEST_CACHE_DIR ??= mkdtempSync(join(tmpdir(), 'playwright-transform-'));

  // Each invocation cleans its output before starting. Parallel cockpit
  // projects otherwise delete one another's in-progress traces.
  const project = process.env.NX_TASK_TARGET_PROJECT ?? '';
  if (
    process.argv[2] === 'test' &&
    /^cockpit-[a-z0-9-]+$/.test(project) &&
    !process.argv.some(arg => /^--output(?:=|$)/.test(arg))
  ) {
    process.argv.push('--output', join('test-results', project));
  }
}
