import { build, type Plugin } from 'esbuild';
import { execFileSync } from 'node:child_process';
import {
  copyFile,
  chmod,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { browserFiles } from './package/browser-files.js';
import { smallGuest, smallStyles } from './package/minify-text.mjs';
import { packaged, runtimeFiles } from './package/runtime-files.mjs';

const out = resolve(import.meta.dirname, '../../dist/libs/answer-ui');
// A release packs this whole folder, so nothing of an earlier build may stay.
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
// The feed and the message sources load the compiler on first use. Point
// that import at the compiler's own file instead of inlining the parser, and
// keep one copy of the feed for the framework bindings and this entry.
const lazyCompiler: Plugin = {
  name: 'lazy-compiler',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/page-compiler$/ }, (args) =>
      args.kind === 'dynamic-import'
        ? { path: './page-compiler.js', external: true }
        : undefined
    );
    ctx.onResolve({ filter: /^\.\/part-feed\.js$/ }, (args) =>
      args.kind === 'entry-point'
        ? undefined
        : { path: './part-feed.js', external: true }
    );
  },
};
const common = {
  bundle: true,
  format: 'esm' as const,
  target: 'es2022',
  outdir: out,
  legalComments: 'inline' as const,
};
await build({
  ...common,
  platform: 'browser',
  plugins: [packaged, lazyCompiler],
  entryPoints: {
    index: 'src/index.ts',
    messages: 'src/messages.ts',
    'part-feed': 'src/part-feed.ts',
  },
  minify: true,
});
await mkdir(resolve(out, 'chunks'));
for (const [file, text] of Object.entries(await runtimeFiles()))
  await writeFile(resolve(out, file), text);
// What a page loads to compile a block, and the public entry with the
// instructions for a model. The compiler they share is a file beside them.
// Neither runs code that comes later: the import that `content` has for it
// goes with the function that nothing here calls.
const nothingLater: Plugin = {
  name: 'nothing-later',
  setup(ctx) {
    ctx.onResolve({ filter: /^\./ }, ({ kind, path }) =>
      kind === 'dynamic-import' ? { path, external: true } : undefined
    );
  },
};
const { metafile } = await build({
  ...common,
  platform: 'node',
  entryPoints: {
    compiler: 'src/compiler-api.ts',
    'page-compiler': 'src/page-compiler.ts',
  },
  plugins: [nothingLater],
  splitting: true,
  chunkNames: 'compiler-core',
  metafile: true,
});
const compilers = Object.values(metafile.outputs);
if (
  compilers.length !== 3 ||
  compilers.some(({ imports }) =>
    imports.some(({ kind }) => kind !== 'import-statement')
  )
)
  throw Error('The compiler is not in the three files of the package');
const cli = await build({
  ...common,
  platform: 'node',
  entryPoints: { cli: 'package/cli.ts', 'control-replay': 'src/control-replay.ts' },
  splitting: true,
  chunkNames: 'server-[hash]',
  metafile: true,
  // The command runs a block as the worker does.
  plugins: [packaged, smallGuest],
});
// The package build intentionally ignores eval/ as a cache input. Fail even
// for a tree-shaken import of a benchmark into either public command.
for (const inputs of [metafile.inputs, cli.metafile.inputs]) {
  for (const file of Object.keys(inputs)) {
    if (file.startsWith('eval/'))
      throw Error('Benchmark imported by the compiler or CLI: ' + file);
  }
}
await chmod(resolve(out, 'cli.js'), 0o755);
// Keep framework imports external and the dynamic runtime import pointed at
// the same public entry that owns the worker pool registry. One file per
// module, so the default renderer stays a separate lazy import.
const adapters = [
  'binding',
  'runtime-report',
  'view-input',
  'preload',
  'settings',
  'rendered-controls',
  'react',
  'react-hooks',
  'react-chat',
  'effects',
  'effect',
  'resource-graph',
  'tables',
  'view/codes',
  'view/match',
  'view/arrow',
  'view/group',
  'view/path',
  'view/motion',
  'view/travel',
  'view/range',
  'view/direct-input',
  'view/items',
  'view/text',
  'view/text-field',
  'view/number-field',
  'view/time-field',
  'view/chart',
  // The sign of a tone, a table with rows to point out, and a metric.
  'view/sign',
  'view/table',
  'view/metric',
  // A part of the page with a file of its own. The styles of them all are one
  // text, in `view/styles`.
  'view/part',
  ...['note', 'badge', 'facts', 'details', 'choice'].map(
    (tag) => 'view/' + tag
  ),
  // The tags that each draw one thing by themselves, and what they share.
  'view/parts',
  ...[
    'code',
    'tokens',
    'plot',
    'graph',
    'sequence',
    'meter',
    'timeline',
    'formula',
    'steps',
    'map',
    'cells',
    'compass',
    'vectors',
    'runway',
    'player',
    'numberline',
    'strip',
    'distribution',
    'evidence',
    'traces',
    'regions',
    'edits',
    'lineage',
    'lineage-data',
    'lineage-editor',
    'equation',
    'equation-check',
    'balance',
    'motion-graph',
    'motion-math',
    'unicode',
    'slice',
    'slice-orbit',
    'solid',
    'solid-math',
    'frames',
    'counterexample',
  ].map((tag) => 'view/' + tag),
  'view/highlight',
  'view/graph-layout',
  'view/label-room',
  // How amounts of money and those with many zeros are written, and the dates of a timeline.
  'view/money',
  'view/vast',
  'view/timeline-dates',
  // What a word in a drawing lies on, so that it reads there.
  'view/ground',
  'view/formula-math',
  // What a compass and arrows share: bearings, and room for their names.
  'view/bearing',
  'view/dom',
  'view/color',
  'view/names',
  'view/range-fill',
  'view/grid-rows',
  'view/sheet',
  'view/results',
  'view/styles',
  'view/focus',
  'view/labels',
  'view/notice',
  'view/settings-report',
  'view/react',
];
await build({
  ...common,
  bundle: false,
  outbase: 'src',
  plugins: [smallStyles],
  entryPoints: adapters.map((name) => 'src/' + name + '.ts'),
});
// Angular components ship partially compiled, with the declarations the
// Angular compiler of the consuming application reads. The same declarations
// replace the plain ones the workspace resolves through its path alias.
const angular = ['angular', 'angular-inject', 'angular-chat', 'view/angular'];
execFileSync(
  process.execPath,
  [
    resolve('../../node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js'),
    '-p',
    'tsconfig.angular.json',
  ],
  { stdio: 'inherit' }
);
await mkdir(resolve(out, 'view'), { recursive: true });
for (const file of angular) {
  const compiled = 'dist/ng/answer-ui/src/' + file;
  await copyFile(compiled + '.js', resolve(out, file + '.js'));
  await copyFile(
    compiled + '.d.ts',
    'dist/types/answer-ui/src/' + file + '.d.ts'
  );
}
for (const file of [
  'index',
  'api',
  'language',
  'compiler-api',
  'control-replay',
  'page-compiler',
  'correction',
  'messages',
  'part-feed',
  ...adapters,
  ...angular,
]) {
  const target = resolve(
    out,
    (file === 'compiler-api' ? 'compiler' : file) + '.d.ts'
  );
  await mkdir(dirname(target), { recursive: true });
  await copyFile('dist/types/answer-ui/src/' + file + '.d.ts', target);
}
// Nothing in the package asks for these two. They are for apps that name them.
await copyFile(
  new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm')),
  resolve(out, 'engine.wasm')
);
await copyFile('dist/quickjs-8m.wasm', resolve(out, 'quickjs-8m.wasm'));
for (const page of ['LICENSE.md', 'README.md', 'REFERENCE.md'])
  await copyFile(page, resolve(out, page));
const notices = [];
for (const pkg of [
  '@babel/parser',
  '@babel/types',
  '@cacheplane/partial-markdown',
  'effect',
  'zod',
  'quickjs-emscripten-core',
  '@jitl/quickjs-wasmfile-release-sync',
  '@jitl/quickjs-ffi-types',
]) {
  notices.push(
    pkg +
      '\n' +
      (await readFile('../../node_modules/' + pkg + '/LICENSE', 'utf8'))
  );
}
await writeFile(resolve(out, 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n'));
const {
  name,
  version,
  description,
  keywords,
  license,
  repository,
  homepage,
  bugs,
  dependencies,
  peerDependencies,
  peerDependenciesMeta,
} = JSON.parse(await readFile('package.json', 'utf8'));
const entry = (base: string) => ({
  types: './' + base + '.d.ts',
  import: './' + base + '.js',
  default: './' + base + '.js',
});
const manifest = {
  name,
  version,
  description,
  keywords,
  license,
  repository,
  homepage,
  bugs,
  dependencies,
  peerDependencies,
  peerDependenciesMeta,
  type: 'module',
  sideEffects: false,
  types: './index.d.ts',
  exports: {
    './effects': entry('effects'),
    './effect': entry('effect'),
    '.': entry('index'),
    './react': entry('react'),
    // The chat registrations alone. They name no module of the renderer, so
    // a bundler that splits by file keeps the renderer out of the first
    // download. The framework entries above export the renderer too.
    './react/chat': entry('react-chat'),
    './angular': entry('angular'),
    './angular/chat': entry('angular-chat'),
    './compiler': entry('compiler'),
    './control-replay': entry('control-replay'),
    './messages': entry('messages'),
    './tables': entry('tables'),
    './worker.js': './worker.js',
    './engine.wasm': './engine.wasm',
    './quickjs-8m.wasm': './quickjs-8m.wasm',
  },
  bin: { 'answer-ui': 'cli.js' },
  files: [
    ...browserFiles,
    'engine.wasm',
    'quickjs-8m.wasm',
    ...[...adapters, ...angular].flatMap((name) => [
      name + '.js',
      name + '.d.ts',
    ]),
    'cli.js',
    ...Object.keys(cli.metafile.outputs).map(file => basename(file)).filter(file => file.startsWith('server-')),
    'control-replay.js',
    'control-replay.d.ts',
    'compiler.js',
    'compiler-core.js',
    'page-compiler.js',
    'page-compiler.d.ts',
    'messages.js',
    'messages.d.ts',
    'part-feed.js',
    'part-feed.d.ts',
    'index.d.ts',
    'api.d.ts',
    'language.d.ts',
    'compiler.d.ts',
    'correction.d.ts',
    'README.md',
    'REFERENCE.md',
  ],
};
await writeFile(
  resolve(out, 'package.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
console.log('Built', name, version, 'at', out);
