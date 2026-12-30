import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import type { AnswerUiPart } from './messages';

// The parser is the bulk of the compiler. Record the moment it is evaluated.
const loaded = vi.hoisted(() => ({ parser: false }));
vi.mock('@babel/parser', async (original) => {
  loaded.parser = true;
  return original();
});

const source = 'function Answer() {\n  return (<stack><text>Hi</text></stack>)\n}';
const part: AnswerUiPart = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  position: 0,
  epoch: 0,
  source,
  phase: 'complete',
};

test('the compiler loads on the first open, not with the feed or the bindings', async () => {
  const { createPartFeed, fromAgentMessage } = await import('./messages');
  await import('./binding');
  expect(loaded.parser).toBe(false);

  const feed = createPartFeed();
  feed.update(part);
  expect(typeof fromAgentMessage).toBe('function');
  expect(loaded.parser).toBe(false);

  const revisions: number[] = [];
  await feed.source.open((event) => {
    if (event.type === 'program') revisions.push(event.program.revision);
  }, new AbortController().signal);
  expect(loaded.parser).toBe(true);
  expect(revisions).toEqual([1]);
  feed.dispose();
});

// Every module an entry loads without a dynamic import: `import` and
// `export ... from`, followed through the files of this package.
// `deferred` names imports that the build turns into dynamic ones: the
// component an Angular `@defer` block renders.
function staticGraph(entry: string, deferred: readonly string[] = []) {
  const files = new Set<string>();
  const bare = new Set<string>();
  const queue = [resolve(import.meta.dirname, entry)];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const text = readFileSync(file, 'utf8');
    const names = [
      ...text.matchAll(
        /^(?:import|export)\s+(?!type\b)(?:[^;'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm
      ),
    ].map((found) => found[1]);
    for (const name of names) {
      if (deferred.includes(name)) continue;
      if (!name.startsWith('.')) {
        bare.add(name);
        continue;
      }
      const base = resolve(dirname(file), name.replace(/\.js$/, ''));
      const found = [base + '.ts', base + '/index.ts', base].find(
        (candidate) => existsSync(candidate) && statSync(candidate).isFile()
      );
      if (!found) throw Error('Cannot resolve ' + name + ' from ' + file);
      queue.push(found);
    }
  }
  const root = import.meta.dirname + '/';
  return {
    files: [...files].map((file) => file.replace(root, '')).sort(),
    bare: [...bare].sort(),
  };
}
const heavy = /(^|\/)(compiler|compiler-api|page-compiler|index|runtime|worker|jsx|lowering)\.ts$/;
const heavyPackage = /@babel|quickjs|@jitl|^effect$|^openai|^zod/;

test.each([
  ['messages.ts', ['part-feed.ts']],
  ['part-feed.ts', []],
  ['binding.ts', []],
  ['react-chat.ts', ['preload.ts']],
  ['angular-chat.ts', ['preload.ts']],
  [
    'react.ts',
    ['react-hooks.ts', 'react-chat.ts', 'part-feed.ts', 'binding.ts', 'view/react.ts', 'view/dom.ts'],
  ],
  [
    'angular.ts',
    ['angular-inject.ts', 'angular-chat.ts', 'part-feed.ts', 'binding.ts', 'view/angular.ts', 'view/dom.ts'],
  ],
])(
  'nothing %s loads statically reaches the compiler or the guest runtime',
  (entry, reached) => {
    const graph = staticGraph(entry);
    // The walk is real: it follows re-exports into the modules that hold the code.
    expect(graph.files).toEqual(expect.arrayContaining([entry, ...reached]));
    expect(graph.files.filter((file) => heavy.test(file))).toEqual([]);
    expect(graph.bare.filter((name) => heavyPackage.test(name))).toEqual([]);
    // The parts tracker and the block locator are the application's choice
    // (`parts`), or the compiler's own import. No light entry brings them.
    expect(graph.bare).not.toContain('@threadplane/content/message-parts');
  }
);

// A bundler that splits by file (esbuild, so every Angular application)
// gives a module to the first download when the first download and a lazy
// chunk both reach it statically, used or not, and takes every other module
// of that lazy chunk with it. So the module an application registers
// through must reach no module of the renderer it defers: not by naming
// one, and not by sharing a helper with it. `./react` and `./angular`
// export the renderer and can never qualify. `./react/chat` and
// `./angular/chat` are these two files.
test.each([
  ['react-chat.ts', 'view/react.ts', []],
  ['angular-chat.ts', 'view/angular.ts', ['./view/angular.js']],
])(
  '%s loads no module statically that the renderer it defers also loads',
  (registration, renderer, deferred) => {
    const eager = staticGraph(registration, deferred).files;
    const lazy = new Set(staticGraph(renderer).files);
    expect(eager).toContain(registration);
    expect(eager).toContain('preload.ts');
    expect(lazy.has('binding.ts') && lazy.has('view/labels.ts')).toBe(true);
    expect(eager.filter((file) => lazy.has(file))).toEqual([]);
    // The one renderer import is the deferred one, and it is there.
    const text = readFileSync(resolve(import.meta.dirname, registration), 'utf8');
    expect(text).toMatch(
      registration === 'react-chat.ts'
        ? /import\('\.\/view\/react\.js'\)/
        : /@defer \(on immediate\)[\s\S]*<tp-answer-ui-block/
    );
  }
);

test('the chat entries are the registration modules, and the framework entries reach the renderer', () => {
  const manifest = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')
  ) as { exports: Record<string, string> };
  expect(manifest.exports['./react/chat']).toBe('./src/react-chat.ts');
  expect(manifest.exports['./angular/chat']).toBe('./src/angular-chat.ts');
  // Why the registrations have entries of their own.
  expect(staticGraph('react.ts').files).toContain('view/react.ts');
  expect(staticGraph('angular.ts').files).toContain('view/angular.ts');
  // What the Angular registration used to import: the label defaults.
  expect(staticGraph('view/angular.ts').files).toContain('view/labels.ts');
  expect(staticGraph('preload.ts').files).toEqual(['preload.ts']);
});

test('ordinary Markdown loads neither Pretable nor an interactive renderer before its first table', () => {
  const graph = staticGraph('tables.ts');
  expect(graph.files).toEqual(['tables.ts']);
  expect(graph.bare).toEqual([]);
  expect(readFileSync(resolve(import.meta.dirname, 'tables.ts'), 'utf8'))
    .toContain("import('./view/grid-rows.js')");
});

test('what the registrations say without the renderer are the default strings', async () => {
  const { defaultLabels } = await import('./view/labels');
  const { RELOAD, UNLOADED } = await import('./preload');
  const text = readFileSync(resolve(import.meta.dirname, 'angular-chat.ts'), 'utf8');
  expect(text).toContain("const LOADING = '" + defaultLabels.loading + "';");
  expect(UNLOADED).toBe(defaultLabels.unloaded);
  expect(RELOAD).toBe(defaultLabels.reload);
  expect(defaultLabels.retry).toBe('Retry');
});

test('the walk sees a static compiler import and ignores a dynamic one', () => {
  expect(staticGraph('page-compiler.ts').files).toContain('compiler.ts');
  expect(staticGraph('compiler.ts').bare).toContain('@babel/parser');
  expect(staticGraph('page-compiler.ts').bare).toContain(
    '@threadplane/content/message-parts'
  );
  // `import('./page-compiler')` in the feed and in the message sources is the
  // one way in.
  for (const file of ['part-feed.ts', 'messages.ts'])
    expect(
      readFileSync(resolve(import.meta.dirname, file), 'utf8').match(
        /import\('\.\/[\w-]*compiler[\w-]*'\)/g
      ),
      file
    ).toEqual(["import('./page-compiler')"]);
});

// The instructions for a model are tens of kilobytes, and a page never reads
// them. The public compiler entry has them, for a server.
test('what a page loads to compile a block has no instructions for a model', () => {
  const server = (entry: string) =>
    staticGraph(entry).files.filter((file) => /server|correction/.test(file));
  expect(server('page-compiler.ts')).toEqual([]);
  expect(server('compiler-api.ts').join()).toMatch(
    /server\/contract\.ts.*server\/profile\.ts.*correction\.ts/
  );
});

test('the public compiler cannot load benchmark selectors', () => {
  const files = staticGraph('compiler-api.ts').files;
  expect(files.filter(file => /\/eval\/|\/server\/(agent-intent|capabilities|conversation|semantics)\.ts$/.test(file))).toEqual([]);
});

// The framework entries ship as separate modules, so every package they
// name is resolved from this package by the consumer's package manager.
test.each(['react.ts', 'angular.ts'])(
  'every package %s imports is a declared dependency or peer',
  (entry) => {
    const manifest = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')
    ) as Record<string, Record<string, unknown> | undefined>;
    const declared = new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ]);
    const packages = staticGraph(entry).bare.map((name) =>
      name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/')
    );
    expect(packages.length).toBeGreaterThan(0);
    expect(packages.filter((name) => !declared.has(name))).toEqual([]);
    // A framework peer is optional: the other framework's users do not have it.
    for (const name of packages)
      if (name in (manifest.peerDependencies ?? {}))
        expect(manifest.peerDependenciesMeta?.[name], name).toEqual({
          optional: true,
        });
  }
);
