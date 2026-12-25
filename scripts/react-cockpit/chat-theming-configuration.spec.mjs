import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

test('theming production inputs exclude local fixture and controls', () => {
  const root = resolve('cockpit/chat/theming/react/src');
  const visit = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const path = resolve(dir, name);
      return statSync(path).isDirectory()
        ? visit(path)
        : /\.spec\./.test(path)
        ? []
        : [path];
    });
  for (const path of visit(root))
    assert.doesNotMatch(
      readFileSync(path, 'utf8'),
      /langgraph-proxy|\/__(?:release|history|requests|captures|graph-proof|lifetime)/
    );
  const build = readFileSync('scripts/react-cockpit/build.mjs', 'utf8');
  assert.match(build, /cpSync\(join\(root, appPath, 'src'\)/);
  assert.doesNotMatch(build, /langgraph-proxy/);
});
