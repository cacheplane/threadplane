import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { THREADPLANE_PACKAGES } from './cli.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', 'angular', 'src', 'app');
const overrides = join(here, 'overrides', 'app');

const sources = (directory) =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /(?<!\.spec)\.ts$/.test(entry.name))
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)));

test('every override replaces a file the demo has', () => {
  for (const file of sources(overrides))
    assert.ok(existsSync(join(app, file)), `${file} is not in the demo`);
});

test('the generated consumer imports only published Threadplane packages', () => {
  const published = new Set(THREADPLANE_PACKAGES.map(({ name }) => name));
  const replaced = new Set(sources(overrides));
  for (const [root, files] of [
    [app, sources(app).filter((file) => !replaced.has(file))],
    [overrides, [...replaced]],
  ])
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8');
      for (const [, name] of text.matchAll(
        /(?:from|import)\s*\(?\s*['"](@threadplane\/[a-z0-9-]+)/g
      ))
        assert.ok(published.has(name), `${file} imports ${name}`);
    }
});
