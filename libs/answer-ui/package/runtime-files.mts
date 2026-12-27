// The files the package adds for its engine and its worker, made from the
// source. The package build writes them, and the browser checks serve them.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { build, type BuildOptions, type Plugin } from 'esbuild';
import { smallGuest } from './minify-text.mjs';

const root = resolve(import.meta.dirname, '..');
const source = resolve(root, 'src');

/** Use the package's engine and worker where the source has its own. */
export const packaged: Plugin = {
  name: 'packaged',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/(assets|spawn|inline)$/ }, (args) =>
      args.resolveDir === source
        ? {
            path: resolve(
              root,
              'package',
              args.path === './inline' ? 'inline.ts' : 'assets.ts'
            ),
          }
        : undefined
    );
    ctx.onResolve({ filter: /^\.\/chunks\/.*\.js$/ }, ({ path }) => ({
      path,
      external: true,
    }));
  },
};

/** The page always sends the engine, so a worker brings none of its own. */
const withoutEngine: Plugin = {
  name: 'without-engine',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/inline$/ }, () => ({
      path: 'inline',
      namespace: 'without-engine',
    }));
    ctx.onLoad({ filter: /.*/, namespace: 'without-engine' }, () => ({
      contents:
        "export const inlineVariant = () => { throw Error('The page sent no engine') }",
    }));
  },
};

// The engine's loader falls back to a file of this name beside it. The page
// sends the engine, so nothing asks for that file, but bundlers look for every
// `new URL`: Vite warns that it does not exist, and webpack and Turbopack fail.
const unusedUrl =
  /new URL\("emscripten-module\.wasm",(?:import\.meta\.url|"")\)/g;

async function worker(entry: string, options: BuildOptions) {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    minify: true,
    platform: 'browser',
    target: 'es2022',
    legalComments: 'inline',
    plugins: [withoutEngine, smallGuest],
    ...options,
    write: false,
  });
  const { text } = outputFiles[0];
  if (text.match(unusedUrl)?.length !== 1)
    throw Error('The default Wasm file of the engine loader has moved');
  return text.replace(unusedUrl, '({href:""})');
}

/** By their path in the package. `plugins` can change the source first. */
export async function runtimeFiles(plugins: Plugin[] = []) {
  const [engine, compact, script, chunk] = await Promise.all([
    readFile(
      new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm'))
    ),
    readFile(resolve(root, 'dist/quickjs-8m.wasm')),
    // A classic script runs from a file and from text, and names no other file.
    worker('src/worker.ts', {
      format: 'iife',
      define: { 'import.meta.url': '""' },
      plugins: [withoutEngine, ...plugins, smallGuest],
    }),
    worker('package/chunks/worker-self.ts', {
      format: 'esm',
      plugins: [withoutEngine, ...plugins, smallGuest],
    }),
  ]);
  const changed = [...engine.keys()].filter((i) => engine[i] !== compact[i]);
  if (engine.length !== compact.length || changed.length !== 1)
    throw Error('The compact engine differs in more than its memory');
  return {
    'worker.js': script,
    'chunks/engine.js': `export const packed = "${deflateRawSync(engine, {
      level: 9,
    }).toString('base64')}";\nexport const compactAt = ${changed[0]};\n`,
    'chunks/worker-text.js': `export const text = ${JSON.stringify(script)};\n`,
    'chunks/worker-self.js': chunk,
  };
}
