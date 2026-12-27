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

/** The source files that one reaches by its imports, itself included. Types are not in the package's code. */
function reachedFrom(entry: string, types: boolean) {
  const reached = new Set<string>();
  const visit = (file: string) => {
    if (reached.has(file)) return;
    reached.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, type, from] of source.matchAll(/(?:(import type [^;]*?)?from|import\()\s*'(\.[^']+)'/g))
      if (types || !type) visit(resolve(file, '..', from.replace(/\.js$/, '') + '.ts'));
  };
  visit(resolve(import.meta.dirname, entry));
  return reached;
}

// The view is in the package one file per module, from a list. A module that
// is not in the list is missing for everyone who installs it. The modules of
// the style sheet are not in it: the package has the sheet as one text.
it('has every module that the view imports in the package', () => {
  const build = readFileSync(resolve(import.meta.dirname, '../build-package.mts'), 'utf8');
  const listed = build.slice(build.indexOf('const adapters = ['), build.indexOf('bundle: false'));
  const missing = [...reachedFrom('view/dom.ts', false)]
    .map((file) => file.slice(import.meta.dirname.length + 1).replace(/\.ts$/, ''))
    .filter((name) => !listed.includes(`'${name}'`) && !listed.includes(`'${name.replace(/^view\//, '')}'`));
  expect(missing).toEqual([]);
});

// The docs demos compile view/dom.ts from source with their own settings. One
// import of the engine, also for a type, brings its worker and its WebAssembly
// file into their builds, which cannot take them.
it('keeps the engine out of what the plain view imports', () => {
  const reached = reachedFrom('view/dom.ts', true);
  expect(reached.size).toBeGreaterThan(5);
  const engine = ['binding', 'part-feed', 'index', 'client', 'wasm', 'assets'];
  expect(
    engine.filter((name) =>
      reached.has(resolve(import.meta.dirname, name + '.ts'))
    )
  ).toEqual([]);
});
