import { build } from 'esbuild';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import linker from '@angular/compiler-cli/linker/babel';
import { transformAsync } from '@babel/core';

const dir = import.meta.dirname;
const read = (file) => readFileSync(file, 'utf8');
const root = resolve(dir, '../../..');

// WebKit drops @scope styles on native controls, video and details. Guard
// the first compound of each top-level selector with zero specificity,
// leaving nested rules and keyframes intact.
export function copyReactStyles(from, to, guard) {
  const css = postcss.parse(read(from), { from });
  css.walkRules((rule) => {
    for (let parent = rule.parent; parent; parent = parent.parent) {
      if (parent.type === 'rule' || parent.name === 'keyframes') return;
    }
    rule.selectors = rule.selectors.map(
      (selector) => `:where(${guard})` + selector
    );
  });
  writeFileSync(to, css.toString());
}

// Both packages use the same surface classes. Keep the published React
// stylesheet in its own column so it cannot mask an Angular styling defect.
export function copyCatalogStyles(outdir, foundation = false) {
  const file = foundation ? 'foundation/styles.css' : 'styles.css';
  copyReactStyles(
    root + '/dist/libs/react/src/a2ui/' + file,
    resolve(outdir, foundation ? 'foundation.css' : 'catalog.css'),
    '.native.react, .native.react *'
  );
}

export async function bundleGallery({ entry, outdir }) {
  // Use the same public entry points as a consumer. Link the partial Angular
  // declarations at build time so the examples run without the JIT compiler.
  const { metafile } = await build({
    entryPoints: [entry],
    bundle: true,
    loader: { '.txt': 'text' },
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
          b.onLoad({ filter: /\.m?js$/ }, async ({ path }) => {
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
  // Keep both palettes in the initial stylesheet so the mode icon and
  // preview colors change together, even on the first switch.
  const tokens = root + '/libs/design-tokens/src/lib/';
  const dark = postcss.parse(read(tokens + 'tokens-dark.css'));
  dark.walkRules(':root', (rule) => {
    rule.selector = ':root[data-theme="dark"]';
  });
  writeFileSync(
    outdir + '/tokens.css',
    read(tokens + 'tokens.css') + '\n' + dark.toString()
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
