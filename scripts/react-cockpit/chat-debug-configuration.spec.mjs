import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

test('debug production inputs exclude local test backends and controls', () => {
  const visit = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const path = resolve(dir, name);
      return statSync(path).isDirectory()
        ? visit(path)
        : /\.spec\.|fixture\.json$/.test(path)
        ? []
        : [path];
    });
  for (const path of visit(resolve('cockpit/chat/debug/react/src')))
    assert.doesNotMatch(
      readFileSync(path, 'utf8'),
      /aimock-backend|langgraph-proxy|\/__(?:release|hold|reset|requests|captures|lifetime)/
    );
  assert.doesNotMatch(
    readFileSync('scripts/react-cockpit/build.mjs', 'utf8'),
    /aimock-backend|langgraph-proxy/
  );
});
