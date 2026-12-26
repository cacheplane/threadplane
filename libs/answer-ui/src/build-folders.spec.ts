import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

// The release tools publish dist/libs/<name>. The playground once built into
// that folder, so whichever ran last decided what a release would contain.
it('builds the package and the playground into separate folders', () => {
  const root = resolve(import.meta.dirname, '..');
  const { targets } = JSON.parse(
    readFileSync(resolve(root, 'project.json'), 'utf8')
  );
  const [released] = targets.build.outputs;
  const [playground] = targets.playground.outputs;
  expect(released).toBe('{workspaceRoot}/dist/libs/answer-ui');
  expect((playground + '/').startsWith(released + '/')).toBe(false);
  expect((released + '/').startsWith(playground + '/')).toBe(false);
  const folder = (path: string) => path.replace('{workspaceRoot}', '../..');
  expect(readFileSync(resolve(root, 'vite.config.mts'), 'utf8')).toContain(
    `outDir: '${folder(playground)}'`
  );
  expect(readFileSync(resolve(root, 'build-package.mts'), 'utf8')).toContain(
    `'${folder(released)}'`
  );
});

// The docs demos compile view/dom.ts from source with their own settings. One
// import of the engine, also for a type, brings its worker and its WebAssembly
// file into their builds, which cannot take them.
it('keeps the engine out of what the plain view imports', () => {
  const reached = new Set<string>();
  const visit = (file: string) => {
    if (reached.has(file)) return;
    reached.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, from] of source.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g))
      visit(resolve(file, '..', from.replace(/\.js$/, '') + '.ts'));
  };
  visit(resolve(import.meta.dirname, 'view/dom.ts'));
  expect(reached.size).toBeGreaterThan(5);
  const engine = ['binding', 'part-feed', 'index', 'client', 'wasm', 'assets'];
  expect(
    engine.filter((name) =>
      reached.has(resolve(import.meta.dirname, name + '.ts'))
    )
  ).toEqual([]);
});
