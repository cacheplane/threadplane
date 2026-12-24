import { build, type Plugin } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFile, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { browserFiles } from './package/browser-files.js';

const out = resolve(import.meta.dirname, '../../dist/packages/intelligent-ui');
await mkdir(out, { recursive: true });
const assets: Plugin = {
  name: 'package-assets',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/inline$/ }, (args) =>
      args.resolveDir === resolve('src')
        ? { path: resolve('package/inline.ts') }
        : undefined
    );
    ctx.onResolve({ filter: /^\.\/(assets|spawn)$/ }, (args) =>
      args.resolveDir === resolve('src')
        ? { path: resolve('package/assets.ts') }
        : undefined
    );
  },
};
// The feed and the message sources load the compiler on first use. Point
// that import at the packaged compiler entry instead of inlining the parser,
// and keep one copy of the feed for the framework bindings and this entry.
const lazyCompiler: Plugin = {
  name: 'lazy-compiler',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/compiler-api$/ }, (args) =>
      args.kind === 'dynamic-import'
        ? { path: './compiler.js', external: true }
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
  plugins: [assets, lazyCompiler],
  entryPoints: {
    index: 'src/index.ts',
    messages: 'src/messages.ts',
    'part-feed': 'src/part-feed.ts',
  },
  minify: true,
});
const fallback = 'chunks/fallback';
await build({
  ...common,
  platform: 'browser',
  plugins: [assets],
  entryPoints: {
    worker: 'src/worker.ts',
    [fallback]: '@jitl/quickjs-singlefile-browser-release-sync',
  },
  minify: true,
});
await build({
  ...common,
  platform: 'node',
  entryPoints: { compiler: 'src/compiler-api.ts' },
});
await build({
  ...common,
  platform: 'node',
  entryPoints: { cli: 'package/cli.ts' },
  plugins: [assets],
  banner: { js: '#!/usr/bin/env node' },
});
await chmod(resolve(out, 'cli.js'), 0o755);
// Keep framework imports external and the dynamic runtime import pointed at
// the same public entry that owns the worker pool registry. One file per
// module, so the default renderer stays a separate lazy import.
const adapters = [
  'binding',
  'preload',
  'settings',
  'react',
  'react-hooks',
  'react-chat',
  'effects',
  'effect',
  'resource-graph',
  'view/codes',
  'view/range',
  'view/direct-input',
  'view/items',
  'view/chart',
  'view/dom',
  'view/styles',
  'view/labels',
  'view/settings-report',
  'view/react',
];
await build({
  ...common,
  bundle: false,
  outbase: 'src',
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
  const compiled = 'dist/ng/intelligent-ui/src/' + file;
  await copyFile(compiled + '.js', resolve(out, file + '.js'));
  await copyFile(
    compiled + '.d.ts',
    'dist/types/intelligent-ui/src/' + file + '.d.ts'
  );
}
for (const file of [
  'index',
  'api',
  'language',
  'compiler-api',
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
  await copyFile('dist/types/intelligent-ui/src/' + file + '.d.ts', target);
}
await copyFile(
  new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm')),
  resolve(out, 'engine.wasm')
);
await copyFile('dist/quickjs-8m.wasm', resolve(out, 'quickjs-8m.wasm'));
await copyFile('../../LICENSE', resolve(out, 'LICENSE'));
await copyFile('package/README.md', resolve(out, 'README.md'));
const notices = [];
for (const pkg of [
  '@babel/parser',
  '@cacheplane/partial-markdown',
  'effect',
  'zod',
  'quickjs-emscripten-core',
  '@jitl/quickjs-wasmfile-release-sync',
  '@jitl/quickjs-singlefile-browser-release-sync',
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
  license,
  peerDependencies,
  peerDependenciesMeta,
} = JSON.parse(await readFile('package.json', 'utf8'));
const entry = (base: string) => ({
  types: './' + base + '.d.ts',
  import: './' + base + '.js',
});
const manifest = {
  name,
  version,
  description,
  license,
  private: true,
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
    './messages': entry('messages'),
    './worker.js': './worker.js',
    './engine.wasm': './engine.wasm',
    './quickjs-8m.wasm': './quickjs-8m.wasm',
  },
  bin: { 'threadplane-ui': './cli.js' },
  files: [
    ...browserFiles,
    ...[...adapters, ...angular].flatMap((name) => [
      name + '.js',
      name + '.d.ts',
    ]),
    'cli.js',
    'compiler.js',
    'messages.js',
    'messages.d.ts',
    'part-feed.js',
    'part-feed.d.ts',
    'index.d.ts',
    'api.d.ts',
    'language.d.ts',
    'compiler.d.ts',
    'README.md',
  ],
};
await writeFile(
  resolve(out, 'package.json'),
  JSON.stringify(manifest, null, 2) + '\n'
);
console.log('Built', name, version, 'at', out);
