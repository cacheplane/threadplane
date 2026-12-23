import { build } from 'esbuild';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const dir = 'cockpit/render/intelligent-ui';
const out = resolve('dist', dir, 'react');
await build({
  entryPoints: {
    main: dir + '/react/src/main.tsx',
    styles: dir + '/styles.css',
  },
  outdir: out,
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  tsconfig: dir + '/react/tsconfig.json',
});
const html = await readFile(dir + '/index.html', 'utf8');
await writeFile(
  resolve(out, 'index.html'),
  html.replace(
    '</head>',
    '<link rel="stylesheet" href="./styles.css"><script type="module" src="./main.js"></script></head>'
  )
);
await cp('dist/cockpit-assets/intelligent-ui', resolve(out, 'runtime'), {
  recursive: true,
});
