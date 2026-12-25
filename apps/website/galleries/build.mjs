import { build } from 'esbuild';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import linker from '@angular/compiler-cli/linker/babel';
import { transformAsync } from '@babel/core';

const dir = import.meta.dirname;
const read = (file) => readFileSync(file, 'utf8');
const root = resolve(dir, '../../..');
// Both packages use the same surface classes. Keep the published React
// stylesheet in its own column so it cannot mask an Angular styling defect.
export function copyCatalogStyles(outdir, foundation = false) {
  const file = foundation ? 'foundation/styles.css' : 'styles.css';
  const css = read(root + '/dist/libs/react/src/a2ui/' + file);
  writeFileSync(
    resolve(outdir, foundation ? 'foundation.css' : 'catalog.css'),
    '@scope (.cell:has(> .react)) {\n' + css + '\n}'
  );
}

export async function bundleGallery({ entry, outdir }) {
  // Use the same public entry points as a consumer. Link the partial Angular
  // declarations at build time so the examples run without the JIT compiler.
  const { metafile } = await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'browser',
    target: 'es2022',
    minify: true,
    format: 'esm',
    outdir,
    splitting: true,
    chunkNames: '[name]-[hash]',
    metafile: true,
    jsx: 'automatic',
    tsconfigRaw: {},
    define: {
      ngDevMode: 'false',
      ngJitMode: 'false',
      'process.env.NODE_ENV': '"production"',
    },
    plugins: [
      {
        name: 'built-packages',
        setup(b) {
          b.onResolve({ filter: /^@threadplane\// }, ({ path }) => {
            const [, name, ...rest] = path.split('/');
            const base = root + '/dist/libs/' + name;
            const module = JSON.parse(read(base + '/package.json')).exports[
              ['.', ...rest].join('/')
            ];
            return { path: resolve(base, module.default) };
          });
          b.onLoad({ filter: /\.mjs$/ }, async ({ path }) => {
            const code = read(path);
            if (!code.includes('ɵɵngDeclare')) return;
            const output = await transformAsync(code, {
              filename: path,
              babelrc: false,
              configFile: false,
              plugins: [linker],
              compact: true,
            });
            return { contents: output.code, loader: 'js' };
          });
        },
      },
    ],
  });

  copyFileSync(dir + '/gallery.css', outdir + '/gallery.css');
  for (const asset of ['tokens.css', 'tokens-dark.css'])
    copyFileSync(
      root + '/libs/design-tokens/src/lib/' + asset,
      outdir + '/' + asset
    );
  for (const font of [
    'Archivo-Regular',
    'Archivo-SemiBold',
    'ArchivoBlack-Regular',
    'JetBrainsMono-Bold',
  ]) {
    copyFileSync(
      root + '/marketing/assets/fonts/' + font + '.ttf',
      outdir + '/' + font + '.ttf'
    );
  }

  return metafile;
}
